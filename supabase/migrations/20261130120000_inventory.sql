-- ==============================================================================
-- Migración: Módulo de Inventario (/admin/inventario) + Normalización de Insumos
-- Fecha: 2026-11-30
-- ==============================================================================

-- 1. Tablas de Inventario
CREATE TABLE IF NOT EXISTS public.inventory_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ingredient_id uuid UNIQUE REFERENCES public.ingredients(id) ON DELETE SET NULL,
    name text NOT NULL UNIQUE,
    category text NOT NULL,
    unit_label text NOT NULL DEFAULT 'botella',
    unit_price numeric NOT NULL DEFAULT 0,
    supplier text,
    optimal_stock numeric NOT NULL DEFAULT 0,
    display_order integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_counts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    count_date date NOT NULL DEFAULT CURRENT_DATE,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'completed')),
    total_value numeric NOT NULL DEFAULT 0,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.inventory_count_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    count_id uuid NOT NULL REFERENCES public.inventory_counts(id) ON DELETE CASCADE,
    item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
    quantity numeric NOT NULL DEFAULT 0,
    unit_price_snapshot numeric NOT NULL DEFAULT 0,
    line_value numeric NOT NULL DEFAULT 0,
    optimal_stock_snapshot numeric NOT NULL DEFAULT 0,
    UNIQUE (count_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_category ON public.inventory_items (category, display_order, name);
CREATE INDEX IF NOT EXISTS idx_inventory_counts_date_status ON public.inventory_counts (count_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_inventory_count_items_count_id ON public.inventory_count_items (count_id);
CREATE INDEX IF NOT EXISTS idx_inventory_count_items_item_id ON public.inventory_count_items (item_id);

-- 2. Seguridad RLS y privilegios
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_count_items ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE
    public.inventory_items,
    public.inventory_counts,
    public.inventory_count_items
TO service_role;

DO $$
BEGIN
    CREATE POLICY "service_role_all_inventory_items" ON public.inventory_items
        FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    CREATE POLICY "service_role_all_inventory_counts" ON public.inventory_counts
        FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    CREATE POLICY "service_role_all_inventory_count_items" ON public.inventory_count_items
        FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Unificar botella duplicada: Tres Erres Transparente 40° -> Pisco 3R Transparente 40°
DO $$
DECLARE
    v_keep_id uuid;
    v_dup_id uuid;
BEGIN
    SELECT id INTO v_keep_id FROM public.ingredients WHERE name = 'Pisco 3R Transparente 40°' LIMIT 1;
    SELECT id INTO v_dup_id FROM public.ingredients WHERE name = 'Tres Erres Transparente 40°' LIMIT 1;

    IF v_keep_id IS NOT NULL AND v_dup_id IS NOT NULL AND v_keep_id <> v_dup_id THEN
        UPDATE public.recipe_items ri
        SET ingredient_id = v_keep_id
        WHERE ri.ingredient_id = v_dup_id
          AND NOT EXISTS (
              SELECT 1 FROM public.recipe_items existing
              WHERE existing.recipe_id = ri.recipe_id
                AND existing.ingredient_id = v_keep_id
          );

        UPDATE public.ingredients
        SET is_active = false,
            hide_in_production = true,
            updated_at = now()
        WHERE id = v_dup_id;
    END IF;
END $$;

-- 4. Normalizar proveedor Distribuidora Dorsal
UPDATE public.ingredients
SET supplier = 'Distribuidora Dorsal'
WHERE lower(trim(coalesce(supplier, ''))) IN (
    'dorsal',
    'dorzal',
    'distribuidora dorsal',
    'distribuidora dorzal'
);

UPDATE public.ingredients
SET supplier = trim(supplier)
WHERE supplier IS NOT NULL
  AND supplier <> trim(supplier);

-- 5. Semilla vinculada a ingredients
INSERT INTO public.inventory_items (
    ingredient_id,
    name,
    category,
    unit_label,
    unit_price,
    supplier,
    optimal_stock,
    display_order,
    is_active
)
SELECT
    i.id,
    i.name,
    CASE
        WHEN i.category = 'Licor' THEN 'Licor'
        WHEN i.category = 'Bebida' THEN 'Bebida'
        WHEN i.name ILIKE 'Pulpa %' THEN 'Pulpa'
        WHEN i.name IN ('Limón amarillo', 'Limón sútil', 'Naranja') THEN 'Fruta'
        WHEN i.name = 'Agua filtrada' THEN 'Agua y Hielo'
        ELSE 'Otros'
    END AS category,
    CASE
        WHEN i.name = 'Red Bull Yellow' THEN 'lata'
        WHEN i.category IN ('Licor', 'Bebida') THEN 'botella'
        WHEN i.name ILIKE 'Pulpa %' THEN 'bolsa'
        WHEN i.name IN ('Limón amarillo', 'Naranja') THEN 'malla'
        WHEN i.name = 'Limón sútil' THEN 'kg'
        WHEN i.name = 'Agua filtrada' THEN 'bidón'
        ELSE 'unidad'
    END AS unit_label,
    i.format_price,
    i.supplier,
    0,
    0,
    true
FROM public.ingredients i
WHERE i.is_active = true
  AND i.name NOT IN (
      'Bebida Cola',
      'Jarabe de azúcar',
      'Hielo Cubo/Frappe',
      'Barril Pet 5L Talos',
      'Goma de menta',
      'Albumina',
      'Pomelo',
      'Decoración Desidratada',
      'Decoración Menta'
  )
ON CONFLICT (ingredient_id) DO NOTHING;

-- 6. Ítems propios de bodega
INSERT INTO public.inventory_items (
    ingredient_id,
    name,
    category,
    unit_label,
    unit_price,
    supplier,
    optimal_stock,
    display_order,
    is_active
)
VALUES
    (NULL, 'Coca-Cola Original 3L', 'Bebida', 'botella', 2050, 'Lider', 0, 10, true),
    (NULL, 'Coca-Cola Zero 3L', 'Bebida', 'botella', 2050, 'Lider', 0, 20, true),
    (NULL, 'Sprite 3L', 'Bebida', 'botella', 2050, 'Lider', 0, 30, true),
    (NULL, 'Sprite Zero 3L', 'Bebida', 'botella', 2050, 'Lider', 0, 40, true),
    (NULL, 'Azúcar', 'Azúcar', 'kg', 700, 'La Oferta', 0, 10, true),
    (NULL, 'Hielo Cubo', 'Agua y Hielo', 'kg', 506, 'Hielo Andino', 0, 20, true),
    (NULL, 'Hielo Frappé', 'Agua y Hielo', 'kg', 506, 'Hielo Andino', 0, 30, true)
ON CONFLICT (name) DO NOTHING;
