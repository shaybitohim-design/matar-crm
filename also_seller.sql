alter table public.profiles add column if not exists also_seller boolean not null default false;
update public.profiles set also_seller = true where id in (select id from auth.users where lower(email) = 'shay.bitohim@gmail.com');
