CREATE TABLE IF NOT EXISTS public.agenda_checklist_states (
    checklist_date date PRIMARY KEY,
    checked_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.agenda_checklist_states IS 'Estado marcado del checklist diario de carga en /admin/agenda';
