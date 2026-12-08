-- קמפיינים: הפעלה/כיבוי וסטטיסטיקה לכל קמפיין
alter table public.lists add column if not exists active boolean not null default true;

create or replace function public.campaign_stats()
returns table(list_id bigint, total bigint, active_leads bigint, waiting bigint, cb_today bigint,
              handled bigint, handled_today bigint, hot bigint, not_interested bigint, no_answer bigint, closed bigint)
language sql stable security invoker set search_path = public as $$
  select l.list_id,
    count(*),
    count(*) filter (where l.stage in ('pool','cb','na')),
    count(*) filter (where l.stage in ('pool','na')),
    count(*) filter (where l.stage = 'cb' and l.cb_date <= current_date),
    count(*) filter (where l.handled_at is not null),
    count(*) filter (where l.handled_at >= date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem'),
    count(*) filter (where l.stage in ('hot','seller')),
    count(*) filter (where l.stage = 'no'),
    count(*) filter (where l.stage = 'na'),
    count(*) filter (where l.status = 'נסגר')
  from public.leads l
  where l.list_id is not null
  group by l.list_id
$$;
grant execute on function public.campaign_stats() to authenticated;
