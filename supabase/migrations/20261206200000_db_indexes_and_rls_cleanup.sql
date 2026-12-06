-- 1. Eliminar índices duplicados en public.reminder_logs (se mantienen idx_reminder_logs_quote_id y idx_reminder_logs_sent_at_desc)
DROP INDEX IF EXISTS public.reminder_logs_quote_id_idx;
DROP INDEX IF EXISTS public.reminder_logs_sent_at_idx;

-- 2. Crear índice faltante para FK marketing_wa_queue(client_id)
CREATE INDEX IF NOT EXISTS idx_marketing_wa_queue_client_id
  ON public.marketing_wa_queue (client_id);

-- 3. Cerrar aviso INFO en tabla histórica whatsapp_notification_logs sin borrar datos
DROP POLICY IF EXISTS "deny_api_access" ON public.whatsapp_notification_logs;
CREATE POLICY "deny_api_access"
  ON public.whatsapp_notification_logs
  AS PERMISSIVE
  FOR ALL
  TO public
  USING (false);
