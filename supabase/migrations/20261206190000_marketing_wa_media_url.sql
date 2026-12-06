-- Agrega soporte de imagen opcional (wa_media_url) a plantillas y campañas WhatsApp

ALTER TABLE public.marketing_templates
    ADD COLUMN IF NOT EXISTS wa_media_url text;

ALTER TABLE public.marketing_wa_campaigns
    ADD COLUMN IF NOT EXISTS wa_media_url text;

ALTER TABLE public.marketing_wa_queue
    ADD COLUMN IF NOT EXISTS media_url text;
