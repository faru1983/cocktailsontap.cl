ALTER TABLE public.agenda_checklist_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deny_api_access" ON public.agenda_checklist_states;
CREATE POLICY "deny_api_access"
  ON public.agenda_checklist_states
  AS PERMISSIVE
  FOR ALL
  TO public
  USING (false);
