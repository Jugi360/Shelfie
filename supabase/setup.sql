-- =====================================================================
--  Shelfie cloud setup  —  paste ALL of this into Supabase → SQL Editor → Run
--  Safe to run again: it only adds what's missing and refreshes the rules.
-- =====================================================================

-- ---------- who is allowed in (only these two emails, ever) ----------
create table if not exists public.members (
  email   text primary key,
  role    text not null check (role in ('owner', 'viewer')),
  name    text not null,
  user_id uuid unique
);
insert into public.members (email, role, name) values
  ('austeja.tamulynaite4@gmail.com', 'owner',  'Austeja'),
  ('dziugas.ie@gmail.com',           'viewer', 'Dziugas')
on conflict (email) do update set role = excluded.role, name = excluded.name;
-- link anyone who already signed in before this ran
update public.members m set user_id = u.id from auth.users u where lower(u.email) = m.email and m.user_id is null;

-- Block every other email from creating an account.
create or replace function public.shelfie_guard_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.members where email = lower(new.email)) then
    raise exception 'This Shelfie is private';
  end if;
  update public.members set user_id = new.id where email = lower(new.email);
  return new;
end $$;
drop trigger if exists shelfie_guard_signup on auth.users;
create trigger shelfie_guard_signup before insert on auth.users
  for each row execute function public.shelfie_guard_signup();

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where user_id = auth.uid()
$$;
create or replace function public.owner_id() returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from public.members where role = 'owner' limit 1
$$;

-- ---------- what she shares (her switches) ----------
create table if not exists public.sharing (
  owner       uuid primary key references auth.users (id) on delete cascade,
  wishlist    boolean not null default true,
  books       boolean not null default true,
  progress    boolean not null default true,
  shelves     boolean not null default true,
  collections boolean not null default true,
  notes       boolean not null default true,
  reviews     boolean not null default true,
  stats       boolean not null default true,
  notify_open boolean not null default false,   -- "Let Dziugas know when I'm reading" — off until SHE turns it on
  updated_at  timestamptz not null default now()
);

create or replace function public.is_shared(k text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case k
      when 'wishlist' then s.wishlist   when 'books' then s.books
      when 'progress' then s.progress   when 'shelves' then s.shelves
      when 'collections' then s.collections when 'notes' then s.notes
      when 'reviews' then s.reviews     when 'stats' then s.stats
      else false end
    from public.sharing s where s.owner = public.owner_id()), false)
$$;

-- ---------- her library, in pieces (so each piece can be shared or not) ----------
create table if not exists public.docs (
  owner      uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('vault', 'wishlist', 'books', 'progress', 'reviews', 'notes', 'shelves', 'collections', 'stats')),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, kind)
);

-- ---------- love notes ----------
create table if not exists public.love (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('pool', 'now')),   -- pool = random surprises, now = "send now"
  text         text not null check (char_length(text) between 1 and 500),
  sort         int not null default 0,
  created_at   timestamptz not null default now(),
  delivered_at timestamptz,
  seen_at      timestamptz
);
create index if not exists love_now_idx on public.love (kind, delivered_at);

-- She can only mark notes as delivered/seen, never change what he wrote.
create or replace function public.shelfie_love_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() = 'owner' and (new.text is distinct from old.text or new.kind is distinct from old.kind or new.sort is distinct from old.sort) then
    raise exception 'Only Dziugas can edit love notes';
  end if;
  return new;
end $$;
drop trigger if exists shelfie_love_guard on public.love;
create trigger shelfie_love_guard before update on public.love for each row execute function public.shelfie_love_guard();

-- No more than 40 "send now" notes an hour (stops accidents).
create or replace function public.shelfie_love_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'now' and (select count(*) from public.love where kind = 'now' and created_at > now() - interval '1 hour') >= 40 then
    raise exception 'Slow down, Romeo 💕 (40 notes an hour max)';
  end if;
  return new;
end $$;
drop trigger if exists shelfie_love_limit on public.love;
create trigger shelfie_love_limit before insert on public.love for each row execute function public.shelfie_love_limit();

-- ---------- phone notifications ----------
create table if not exists public.push_subs (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.pings (kind text primary key, at timestamptz not null);

-- Who to notify, and with what — all the rules live here, not in the phone.
create or replace function public.push_targets(p_type text)
returns table (endpoint text, p256dh text, auth text, title text, body text, url text)
language plpgsql security definer set search_path = public as $$
declare
  r text := public.my_role();
  target uuid; t text; b text; u text; last_at timestamptz; ok boolean;
begin
  if r is null then return; end if;
  if p_type = 'opened' then
    if r <> 'owner' then return; end if;
    select s.notify_open into ok from public.sharing s where s.owner = auth.uid();
    if not coalesce(ok, false) then return; end if;
    select p.at into last_at from public.pings p where p.kind = 'opened';
    if last_at is not null and last_at > now() - interval '3 hours' then return; end if;
    insert into public.pings (kind, at) values ('opened', now()) on conflict (kind) do update set at = excluded.at;
    select m.user_id into target from public.members m where m.role = 'viewer';
    t := '📖 ' || (select m.name from public.members m where m.role = 'owner') || ' is reading';
    b := 'Tap to send her a little love 💌';
    u := './#/partner?love=1';
  elsif p_type = 'love' then
    if r <> 'viewer' then return; end if;
    select m.user_id into target from public.members m where m.role = 'owner';
    t := '💌 A note from ' || (select m.name from public.members m where m.role = 'viewer');
    b := 'Open Shelfie to read it';
    u := './#/home';
  elsif p_type = 'test' then
    target := auth.uid();
    t := 'Notifications are on ✨';
    b := 'Shelfie will tap you on the shoulder here 💕';
    u := './';
  else
    return;
  end if;
  return query select s.endpoint, s.p256dh, s.auth, t, b, u from public.push_subs s where s.user_id = target;
end $$;

create or replace function public.push_gone(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subs where endpoint = p_endpoint and public.my_role() is not null
$$;

-- ---------- the rules (Row Level Security) ----------
alter table public.members   enable row level security;
alter table public.sharing   enable row level security;
alter table public.docs      enable row level security;
alter table public.love      enable row level security;
alter table public.push_subs enable row level security;
alter table public.pings     enable row level security;   -- no policies: nobody reads it directly

drop policy if exists "members see each other" on public.members;
create policy "members see each other" on public.members for select to authenticated using (public.my_role() is not null);

drop policy if exists "owner manages sharing" on public.sharing;
create policy "owner manages sharing" on public.sharing for all to authenticated
  using (owner = auth.uid() and public.my_role() = 'owner') with check (owner = auth.uid() and public.my_role() = 'owner');
drop policy if exists "viewer reads sharing" on public.sharing;
create policy "viewer reads sharing" on public.sharing for select to authenticated
  using (public.my_role() = 'viewer' and owner = public.owner_id());

drop policy if exists "owner manages docs" on public.docs;
create policy "owner manages docs" on public.docs for all to authenticated
  using (owner = auth.uid() and public.my_role() = 'owner') with check (owner = auth.uid() and public.my_role() = 'owner');
drop policy if exists "viewer reads shared docs" on public.docs;
create policy "viewer reads shared docs" on public.docs for select to authenticated
  using (public.my_role() = 'viewer' and owner = public.owner_id() and kind <> 'vault' and public.is_shared(kind));

drop policy if exists "viewer writes love" on public.love;
create policy "viewer writes love" on public.love for all to authenticated
  using (public.my_role() = 'viewer') with check (public.my_role() = 'viewer');
drop policy if exists "owner reads love" on public.love;
create policy "owner reads love" on public.love for select to authenticated using (public.my_role() = 'owner');
drop policy if exists "owner marks love seen" on public.love;
create policy "owner marks love seen" on public.love for update to authenticated
  using (public.my_role() = 'owner' and kind = 'now') with check (public.my_role() = 'owner' and kind = 'now');

drop policy if exists "own push subscriptions" on public.push_subs;
create policy "own push subscriptions" on public.push_subs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.my_role() is not null);

grant select, insert, update, delete on public.members, public.sharing, public.docs, public.love, public.push_subs to authenticated;
revoke all on public.members, public.sharing, public.docs, public.love, public.push_subs, public.pings from anon;
grant execute on function public.my_role(), public.owner_id(), public.is_shared(text), public.push_targets(text), public.push_gone(text) to authenticated;
revoke execute on function public.push_targets(text), public.push_gone(text) from anon, public;

-- ---------- live updates (love notes pop up instantly, his view refreshes live) ----------
do $$ begin
  begin alter publication supabase_realtime add table public.love;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.docs;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.sharing; exception when duplicate_object then null; end;
end $$;

select 'Shelfie cloud is ready ✨' as result;
