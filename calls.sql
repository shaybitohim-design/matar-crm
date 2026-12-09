-- שיחות מוויסנטר (CDR): הקלטה, תמלול וסיכום AI
create table if not exists public.calls (
  id bigint generated always as identity primary key,
  call_id text unique,
  at timestamptz,
  phone text,
  lead_id bigint references public.leads(id) on delete set null,
  type text,
  status text,
  duration int,
  dialtime int,
  extension text,
  rep text,
  record_url text,
  summary text,
  transcript jsonb,
  raw jsonb,
  created_at timestamptz not null default now()
);
create index if not exists calls_phone_idx on public.calls(phone);
create index if not exists calls_lead_idx on public.calls(lead_id);
create index if not exists calls_at_idx on public.calls(at);
alter table public.calls enable row level security;
drop policy if exists calls_read on public.calls;
create policy calls_read on public.calls for select to authenticated using (public.my_role() in ('admin','surveyor') or exists(select 1 from public.leads l where l.id=calls.lead_id and l.seller_id=auth.uid()));
grant select on public.calls to authenticated;
grant all on public.calls to service_role;
grant usage, select on all sequences in schema public to service_role;
