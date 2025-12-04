create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  subscription_status text not null default 'free',
  usage_count integer not null default 0,
  gumroad_license_key text,
  gumroad_license_expires_at timestamptz,
  gumroad_license_plan text,
  stripe_customer_id text,
  created_at timestamptz default now()
);

create table if not exists public.ai_logs (
  id bigserial primary key,
  user_id uuid references auth.users (id) on delete cascade,
  mode text,
  latency_ms integer,
  success boolean,
  created_at timestamptz default now()
);

create or replace function public.increment_usage(user_id uuid)
returns void
language plpgsql
security definer
as $$
begin
  update public.profiles
  set usage_count = coalesce(usage_count, 0) + 1
  where id = user_id;
end;
$$;
