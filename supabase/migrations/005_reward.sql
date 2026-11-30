-- 리워드 손익 전용 테이블
CREATE TABLE IF NOT EXISTS public.reward_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business text NOT NULL CHECK (business IN ('illryu', 'j2lab')),
  date date NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  day integer NOT NULL,
  week text NOT NULL,
  category text NOT NULL,
  manager text NOT NULL DEFAULT '',
  product text NOT NULL DEFAULT '',
  sales bigint NOT NULL DEFAULT 0,
  purchase bigint NOT NULL DEFAULT 0,
  slots integer NOT NULL DEFAULT 0,
  source_row_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business, source_row_key)
);

CREATE INDEX IF NOT EXISTS reward_transactions_date_idx ON public.reward_transactions(date);
CREATE INDEX IF NOT EXISTS reward_transactions_business_idx ON public.reward_transactions(business);
CREATE INDEX IF NOT EXISTS reward_transactions_manager_idx ON public.reward_transactions(manager);

CREATE TABLE IF NOT EXISTS public.reward_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date date NOT NULL,
  payer_business text NOT NULL CHECK (payer_business IN ('illryu', 'j2lab', 'shared')),
  usage_type text NOT NULL CHECK (usage_type IN ('공동', '사업자별')),
  item text NOT NULL DEFAULT '',
  amount bigint NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reward_incentive_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business text NOT NULL CHECK (business IN ('illryu', 'j2lab')),
  manager text NOT NULL,
  rate numeric(5,2) NOT NULL DEFAULT 40,
  effective_from date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business, manager, effective_from)
);

CREATE TABLE IF NOT EXISTS public.reward_sync_status (
  business text PRIMARY KEY CHECK (business IN ('illryu', 'j2lab')),
  synced_at timestamptz,
  row_count integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.reward_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date date NOT NULL,
  report_type text NOT NULL DEFAULT 'custom' CHECK (report_type IN ('yesterday', 'month', 'comparison', 'custom')),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reward_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_incentive_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_sync_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY reward_transactions_authenticated_all ON public.reward_transactions
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY reward_expenses_authenticated_all ON public.reward_expenses
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY reward_incentive_rates_authenticated_all ON public.reward_incentive_rates
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY reward_sync_status_authenticated_all ON public.reward_sync_status
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY reward_reports_authenticated_all ON public.reward_reports
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.set_reward_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_reward_transactions_updated_at
  BEFORE UPDATE ON public.reward_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_reward_updated_at();

CREATE TRIGGER trg_reward_expenses_updated_at
  BEFORE UPDATE ON public.reward_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_reward_updated_at();
