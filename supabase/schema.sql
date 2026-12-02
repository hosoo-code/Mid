-- ID PAY schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  amount bigint not null check (amount between 1 and 1000000000),
  status text not null default 'active' check (status in ('active','pending','paid','used','expired','failed')),
  expires_at timestamptz,
  wire_payment_intent_id text unique,
  wire_event_id text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_codes_status_idx on public.payment_codes(status);
create index if not exists payment_codes_created_idx on public.payment_codes(created_at desc);

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider_event_id text unique not null,
  payment_intent_id text not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
alter table public.payment_codes enable row level security;
alter table public.payment_events enable row level security;
-- No public table access. Service-role API routes perform server-side operations.
create policy "admin reads own membership" on public.admin_users for select to authenticated
 using (auth.uid() = user_id);
revoke all on public.payment_codes from anon, authenticated;
revoke all on public.payment_events from anon, authenticated;

create or replace function public.create_payment_codes(p_amount bigint,p_count integer)
returns table(id uuid,code text,amount bigint,status text,created_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare i integer; v_code text; v_id uuid;
begin
 if p_amount < 1 or p_amount > 1000000000 or p_count < 1 or p_count > 100 then
   raise exception 'Invalid amount or count';
 end if;
 for i in 1..p_count loop
   loop
     v_code := 'ID-' || upper(encode(gen_random_bytes(5),'hex'));
     exit when not exists(select 1 from payment_codes p where p.code=v_code);
   end loop;
   insert into payment_codes(code,amount) values(v_code,p_amount)
   returning payment_codes.id,payment_codes.code,payment_codes.amount,payment_codes.status,payment_codes.created_at
   into id,code,amount,status,created_at;
   return next;
 end loop;
end $$;

create or replace function public.start_payment_for_code(p_code text)
returns table(id uuid,code text,amount bigint)
language plpgsql security definer set search_path=public as $$
begin
 return query update payment_codes p
 set status='pending',updated_at=now()
 where p.code=upper(p_code) and p.status='active'
   and (p.expires_at is null or p.expires_at>now())
 returning p.id,p.code,p.amount;
end $$;

create or replace function public.complete_payment_by_wire_intent(p_intent_id text,p_event_id text)
returns boolean language plpgsql security definer set search_path=public as $$
declare found_id uuid;
begin
 insert into payment_events(provider_event_id,payment_intent_id,event_type)
 values(p_event_id,p_intent_id,'payment_intent.succeeded')
 on conflict(provider_event_id) do nothing;
 update payment_codes set status='used',paid_at=now(),updated_at=now(),wire_event_id=p_event_id
 where wire_payment_intent_id=p_intent_id and status in ('pending','active')
 returning id into found_id;
 if found_id is null then
   -- PaymentIntent may be saved a moment after webhook arrival. Idempotent event row remains.
   return false;
 end if;
 return true;
end $$;

grant execute on function public.create_payment_codes(bigint,integer) to service_role;
grant execute on function public.start_payment_for_code(text) to service_role;
grant execute on function public.complete_payment_by_wire_intent(text,text) to service_role;

-- Хэрэглэгчийн оруулсан гүйлгээний утга
alter table public.payment_codes add column if not exists note text;
