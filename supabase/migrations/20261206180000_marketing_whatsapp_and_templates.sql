-- Módulo Marketing: plantillas reutilizables (Email / WhatsApp / Ambos) y cola segura de campañas WhatsApp

CREATE TABLE IF NOT EXISTS public.marketing_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    channel text NOT NULL CHECK (channel IN ('email', 'whatsapp', 'both')),
    subject text,
    preview_text text,
    email_title text,
    email_subtitle text,
    email_body text,
    email_hero_url text,
    email_cta_label text,
    email_cta_url text,
    include_whatsapp_button boolean NOT NULL DEFAULT true,
    wa_body text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.marketing_wa_campaigns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    segment_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
    message_template text NOT NULL,
    status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'paused', 'completed', 'cancelled')),
    total_count integer NOT NULL DEFAULT 0,
    sent_count integer NOT NULL DEFAULT 0,
    failed_count integer NOT NULL DEFAULT 0,
    skipped_count integer NOT NULL DEFAULT 0,
    daily_limit_snapshot integer NOT NULL DEFAULT 30,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz DEFAULT now(),
    finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.marketing_wa_queue (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES public.marketing_wa_campaigns(id) ON DELETE CASCADE,
    client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
    phone text NOT NULL,
    recipient_name text NOT NULL,
    rendered_message text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
    error_message text,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (campaign_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_marketing_wa_queue_campaign_status
    ON public.marketing_wa_queue (campaign_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_marketing_wa_campaigns_status
    ON public.marketing_wa_campaigns (status, created_at DESC);

ALTER TABLE public.marketing_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_wa_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_wa_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_marketing_templates" ON public.marketing_templates;
CREATE POLICY "service_role_all_marketing_templates"
    ON public.marketing_templates FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_marketing_wa_campaigns" ON public.marketing_wa_campaigns;
CREATE POLICY "service_role_all_marketing_wa_campaigns"
    ON public.marketing_wa_campaigns FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_marketing_wa_queue" ON public.marketing_wa_queue;
CREATE POLICY "service_role_all_marketing_wa_queue"
    ON public.marketing_wa_queue FOR ALL TO service_role USING (true) WITH CHECK (true);
