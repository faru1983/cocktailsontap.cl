-- Mínimos de litros configurables por región para eventos (Portátil y Muro)
ALTER TABLE public.regions
  ADD COLUMN IF NOT EXISTS event_min_portatil_liters integer NULL,
  ADD COLUMN IF NOT EXISTS event_min_muro_liters integer NULL;

ALTER TABLE public.regions
  DROP CONSTRAINT IF EXISTS regions_event_min_portatil_liters_check,
  ADD CONSTRAINT regions_event_min_portatil_liters_check
    CHECK (event_min_portatil_liters IS NULL OR (event_min_portatil_liters >= 5 AND event_min_portatil_liters <= 500)),
  DROP CONSTRAINT IF EXISTS regions_event_min_muro_liters_check,
  ADD CONSTRAINT regions_event_min_muro_liters_check
    CHECK (event_min_muro_liters IS NULL OR (event_min_muro_liters >= 20 AND event_min_muro_liters <= 1000));

COMMENT ON COLUMN public.regions.event_min_portatil_liters IS 'Pedido mínimo en litros para Dispensador Portátil en esta región (NULL = hereda default global 10L).';
COMMENT ON COLUMN public.regions.event_min_muro_liters IS 'Pedido mínimo en litros para Muro de Coctelería en esta región (NULL = hereda default global 60L).';
