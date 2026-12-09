-- סוקרת לא יכולה לשנות ליד שכבר הועבר לחלוקה (hot) או למוכרן (seller)
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (public.my_role() = 'admin' or (public.my_role() = 'surveyor' and stage not in ('hot','seller')) or seller_id = auth.uid())
  with check (public.my_role() in ('admin','surveyor') or seller_id = auth.uid());
