ALTER TABLE public.quotes
ALTER COLUMN drinks_per_person TYPE numeric(5,2)
USING drinks_per_person::numeric(5,2);
