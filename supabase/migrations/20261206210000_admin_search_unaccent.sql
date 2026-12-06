-- Búsqueda tolerante a tildes (unaccent), multi-palabra y rápida (pg_trgm) para /admin/quotes y /admin/clients

CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.immutable_unaccent(text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
SET search_path = extensions, public
AS $$
  SELECT extensions.unaccent('extensions.unaccent', $1);
$$;

ALTER TABLE public.quotes
ADD COLUMN IF NOT EXISTS search_text text GENERATED ALWAYS AS (
  lower(public.immutable_unaccent(
    coalesce(client_name, '') || ' ' ||
    coalesce(client_lastname, '') || ' ' ||
    coalesce(client_email, '') || ' ' ||
    coalesce(client_phone, '') || ' ' ||
    coalesce(comuna_name, '') || ' ' ||
    coalesce(comuna_other, '') || ' ' ||
    coalesce(token, '')
  ))
) STORED;

ALTER TABLE public.clients
ADD COLUMN IF NOT EXISTS search_text text GENERATED ALWAYS AS (
  lower(public.immutable_unaccent(
    coalesce(first_name, '') || ' ' ||
    coalesce(last_name, '') || ' ' ||
    coalesce(email, '') || ' ' ||
    coalesce(phone, '')
  ))
) STORED;

CREATE INDEX IF NOT EXISTS idx_quotes_search_text_trgm
  ON public.quotes USING gin (search_text extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_clients_search_text_trgm
  ON public.clients USING gin (search_text extensions.gin_trgm_ops);
