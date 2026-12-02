-- NEXBOOST payment metadata migration
-- plan: standardized payment plan ('trial', 'weekly', 'monthly')
-- device/network: explicit customer selections used for DNS setup and admin records

alter table public.payments
  add column if not exists plan text;

alter table public.payments
  add column if not exists network text,
  add column if not exists device text,
  add column if not exists created_at timestamptz;

update public.payments
set plan = lower(coalesce(plan, 'monthly'))
where plan is null or btrim(plan) = '';

alter table public.payments
  alter column plan set default 'monthly',
  alter column plan set not null,
  alter column created_at set default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'payments_plan_check' and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_plan_check
      check (plan in ('trial', 'weekly', 'monthly'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'payments_device_check' and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_device_check
      check (device is null or device in ('android', 'iphone'));
  end if;
end $$;

NOTIFY pgrst, 'reload schema';
