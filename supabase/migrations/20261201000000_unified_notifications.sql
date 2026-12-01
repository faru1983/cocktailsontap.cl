-- Unificación de historial de notificaciones (Email + WhatsApp),
-- lista de omitidos por email/teléfono y reglas configurables en site_settings.

-- 1. Ampliar reminder_logs como bitácora única de notificaciones
ALTER TABLE public.reminder_logs
    ADD COLUMN IF NOT EXISTS event_type text,
    ADD COLUMN IF NOT EXISTS recipient_phone text,
    ADD COLUMN IF NOT EXISTS recipient_name text,
    ADD COLUMN IF NOT EXISTS message_preview text;

ALTER TABLE public.reminder_logs
    DROP CONSTRAINT IF EXISTS reminder_logs_source_check;

ALTER TABLE public.reminder_logs
    ADD CONSTRAINT reminder_logs_source_check
    CHECK (source = ANY (ARRAY['auto'::text, 'manual'::text, 'cron'::text]));

CREATE INDEX IF NOT EXISTS idx_reminder_logs_sent_at_desc
    ON public.reminder_logs (sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_reminder_logs_channel
    ON public.reminder_logs (channel);

CREATE INDEX IF NOT EXISTS idx_reminder_logs_quote_id
    ON public.reminder_logs (quote_id);

-- Normalizar event_type y teléfono en registros existentes de reminder_logs
UPDATE public.reminder_logs
SET
    event_type = CASE
        WHEN source = 'cron' THEN 'reminder_auto'
        ELSE 'reminder_manual'
    END
WHERE event_type IS NULL;

UPDATE public.reminder_logs
SET
    recipient_phone = recipient_email,
    recipient_email = NULL
WHERE channel = 'whatsapp'
  AND recipient_phone IS NULL
  AND recipient_email IS NOT NULL
  AND recipient_email NOT LIKE '%@%';

-- Enriquecer recordatorios WhatsApp existentes con datos de whatsapp_notification_logs (sin duplicar)
UPDATE public.reminder_logs r
SET
    recipient_phone = COALESCE(r.recipient_phone, w.recipient_phone),
    recipient_name = COALESCE(r.recipient_name, w.recipient_name),
    message_preview = COALESCE(r.message_preview, w.message_preview),
    event_type = COALESCE(w.event_type, r.event_type)
FROM public.whatsapp_notification_logs w
WHERE r.channel = 'whatsapp'
  AND w.event_type IN ('reminder_auto', 'reminder_manual')
  AND r.quote_id IS NOT NULL
  AND w.quote_id = r.quote_id
  AND ABS(EXTRACT(EPOCH FROM (w.created_at - r.sent_at))) <= 120;

-- Migrar envíos transaccionales / manuales / no duplicados desde whatsapp_notification_logs
INSERT INTO public.reminder_logs (
    quote_id,
    template_id,
    template_name,
    channel,
    sent_at,
    client_id,
    recipient_email,
    recipient_phone,
    recipient_name,
    message_preview,
    status,
    error,
    trigger,
    target_date,
    source,
    event_type
)
SELECT
    w.quote_id,
    NULL,
    CASE
        WHEN w.event_type = 'reminder_auto' THEN 'Recordatorio Automático'
        WHEN w.event_type = 'reminder_manual' THEN 'Recordatorio Manual'
        ELSE NULL
    END,
    'whatsapp',
    w.created_at,
    q.client_id,
    q.client_email,
    w.recipient_phone,
    COALESCE(
        NULLIF(w.recipient_name, ''),
        NULLIF(TRIM(CONCAT_WS(' ', q.client_name, q.client_lastname)), '')
    ),
    w.message_preview,
    w.status,
    w.error,
    NULL,
    q.event_date,
    w.source,
    w.event_type
FROM public.whatsapp_notification_logs w
LEFT JOIN public.quotes q ON q.id = w.quote_id
WHERE (
    w.event_type NOT IN ('reminder_auto', 'reminder_manual')
    OR NOT EXISTS (
        SELECT 1
        FROM public.reminder_logs r
        WHERE r.channel = 'whatsapp'
          AND r.quote_id = w.quote_id
          AND ABS(EXTRACT(EPOCH FROM (w.created_at - r.sent_at))) <= 120
    )
)
AND NOT EXISTS (
    SELECT 1
    FROM public.reminder_logs r2
    WHERE r2.channel = 'whatsapp'
      AND r2.sent_at = w.created_at
      AND COALESCE(r2.recipient_phone, '') = COALESCE(w.recipient_phone, '')
      AND COALESCE(r2.event_type, '') = COALESCE(w.event_type, '')
);

-- 2. Ampliar reminder_suppressions para soportar email y/o teléfono (E.164)
ALTER TABLE public.reminder_suppressions
    ALTER COLUMN email DROP NOT NULL;

ALTER TABLE public.reminder_suppressions
    ADD COLUMN IF NOT EXISTS phone text;

ALTER TABLE public.reminder_suppressions
    DROP CONSTRAINT IF EXISTS reminder_suppressions_contact_check;

ALTER TABLE public.reminder_suppressions
    ADD CONSTRAINT reminder_suppressions_contact_check
    CHECK (email IS NOT NULL OR phone IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS reminder_suppressions_phone_unique
    ON public.reminder_suppressions (phone)
    WHERE phone IS NOT NULL;

-- 3. Configuraciones en site_settings (reglas recordatorios + interruptores email)
INSERT INTO public.site_settings (key, value, category, is_active, description) VALUES
    ('reminders_min_draft_age_days', '2', 'reminders', true, 'Días mínimos de antigüedad de un borrador antes de enviar recordatorios automáticos'),
    ('reminders_auto_cancel_expired_enabled', 'false', 'reminders', true, 'Cancelar automáticamente cotizaciones draft cuya fecha de evento ya venció'),
    ('reminders_auto_cancel_after_days', '1', 'reminders', true, 'Días tras la fecha del evento antes de pasar un draft vencido a cancelada'),
    ('email_notify_enabled', 'true', 'email_notifications', true, 'Interruptor maestro para envíos automáticos de Correo desde cocktailsontap.cl'),
    ('email_notify_web_event_quote', 'true', 'email_notifications', true, 'Enviar correo al cotizar un evento'),
    ('email_notify_web_direct_order', 'true', 'email_notifications', true, 'Enviar correo de confirmación al pedir barriles 5L'),
    ('email_notify_event_confirmed', 'true', 'email_notifications', true, 'Enviar correo de confirmación al reservar un evento'),
    ('email_notify_payment_registered', 'true', 'email_notifications', true, 'Enviar correo comprobante al registrar un pago o abono en /admin'),
    ('email_notify_direct_dispatched', 'true', 'email_notifications', true, 'Enviar correo con seguimiento al marcar pedido en reparto')
ON CONFLICT (key) DO NOTHING;
