-- מטר – מערכת לידים: מבנה הנתונים
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'surveyor' check (role in ('surveyor','seller','admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.lists (
  id bigint generated always as identity primary key,
  name text not null,
  total int not null default 0,
  sent int not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.leads (
  id bigint generated always as identity primary key,
  phone text not null unique,
  name text not null default '',
  extra text not null default '',
  list_id bigint references public.lists(id) on delete set null,
  stage text not null default 'pool' check (stage in ('pool','hot','seller','cb','no','na')),
  surveyor_id uuid references public.profiles(id),
  seller_id uuid references public.profiles(id),
  status text not null default '',
  insurance text not null default '',
  id_num text not null default '',
  birth date,
  id_issue date,
  email text not null default '',
  notes text not null default '',
  cb_date date,
  cb_time text not null default '',
  seller_cb date,
  price numeric,
  seller_notes text not null default '',
  calls int not null default 0,
  sent_to_dialer boolean not null default false,
  handled_at timestamptz,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_stage_idx on public.leads(stage);
create index if not exists leads_list_idx on public.leads(list_id);
create index if not exists leads_seller_idx on public.leads(seller_id);
create index if not exists leads_surveyor_idx on public.leads(surveyor_id, handled_at);

create table if not exists public.lead_events (
  id bigint generated always as identity primary key,
  lead_id bigint not null references public.leads(id) on delete cascade,
  user_id uuid references public.profiles(id),
  action text not null,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index if not exists lead_events_lead_idx on public.lead_events(lead_id);

-- helpers
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() and active $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();

-- new auth user -> profile (Shay is the first admin)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  insert into public.profiles(id, full_name, role)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
          case when lower(new.email) = 'shay.bitohim@gmail.com' then 'admin' else 'surveyor' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- security
alter table public.profiles enable row level security;
alter table public.lists enable row level security;
alter table public.leads enable row level security;
alter table public.lead_events enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (public.my_role() is not null);
drop policy if exists profiles_admin on public.profiles;
create policy profiles_admin on public.profiles for update to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

drop policy if exists lists_read on public.lists;
create policy lists_read on public.lists for select to authenticated using (public.my_role() is not null);
drop policy if exists lists_admin on public.lists;
create policy lists_admin on public.lists for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- leads: admins everything; surveyors read/update leads (to open a card on a call); sellers only their own
drop policy if exists leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated
  using (public.my_role() in ('admin','surveyor') or seller_id = auth.uid());
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (public.my_role() in ('admin','surveyor') or seller_id = auth.uid())
  with check (public.my_role() in ('admin','surveyor') or seller_id = auth.uid());
drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads for insert to authenticated with check (public.my_role() in ('admin','surveyor'));
drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists events_read on public.lead_events;
create policy events_read on public.lead_events for select to authenticated using (public.my_role() is not null);
drop policy if exists events_insert on public.lead_events;
create policy events_insert on public.lead_events for insert to authenticated with check (user_id = auth.uid());

grant select, insert, update, delete on public.profiles, public.lists, public.leads, public.lead_events to authenticated;
grant usage on all sequences in schema public to authenticated;

-- live updates for the distribution screen
do $$ begin
  begin alter publication supabase_realtime add table public.leads; exception when others then null; end;
end $$;
