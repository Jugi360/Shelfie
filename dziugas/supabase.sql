-- Dziugas's own backup, in a table of its own. It adds one table and changes nothing that Austeja's Shelfie uses.
create table if not exists public.his_shelf (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.his_shelf enable row level security;
drop policy if exists "only his" on public.his_shelf;
create policy "only his" on public.his_shelf for all to authenticated
  using (user_id = auth.uid() and public.my_role() = 'viewer')
  with check (user_id = auth.uid() and public.my_role() = 'viewer');
revoke all on public.his_shelf from anon;
grant select, insert, update, delete on public.his_shelf to authenticated;
notify pgrst, 'reload schema';
