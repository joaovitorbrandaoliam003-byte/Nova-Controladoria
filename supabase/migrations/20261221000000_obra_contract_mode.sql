ALTER TABLE public.obras ADD COLUMN IF NOT EXISTS contract_mode text NOT NULL DEFAULT 'fixed' CHECK (contract_mode IN ('fixed', 'variable'));
