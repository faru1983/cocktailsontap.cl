-- Cantidad y costo adicional de vasos PET desechables para eventos ($200 CLP c/u).
-- Para modalidad 'reusable' o venta directa, ambos valores quedan en 0.
ALTER TABLE public.quotes
    ADD COLUMN IF NOT EXISTS glassware_quantity integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS glassware_cost integer NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'quotes_glassware_quantity_check'
    ) THEN
        ALTER TABLE public.quotes
            ADD CONSTRAINT quotes_glassware_quantity_check
            CHECK (glassware_quantity >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'quotes_glassware_cost_check'
    ) THEN
        ALTER TABLE public.quotes
            ADD CONSTRAINT quotes_glassware_cost_check
            CHECK (glassware_cost >= 0);
    END IF;
END $$;

COMMENT ON COLUMN public.quotes.glassware_quantity IS
    'Cantidad de vasos PET desechables 360 ml solicitados para el evento (0 cuando es reusable o venta directa).';

COMMENT ON COLUMN public.quotes.glassware_cost IS
    'Costo total congelado en CLP por vasos PET desechables (glassware_quantity * valor unitario vigente o ajuste manual admin).';
