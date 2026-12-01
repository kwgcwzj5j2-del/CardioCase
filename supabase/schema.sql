-- CardioCase – Supabase séma
-- Futtatás: Supabase Dashboard → SQL Editor → New query → beillesztés → Run

-- 1) Csoportok (regisztráció csoportkóddal)
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique,
  created_at timestamptz not null default now()
);

-- 2) Profilok
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  group_id uuid references public.groups(id),
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now()
);

-- 3) Esetek (a teljes eset JSON-ban, hogy az app változtatás nélkül olvassa)
create table if not exists public.cases (
  id text primary key,
  category text not null check (category in ('stemi', 'sbo', 'oszt', 'amb')),
  topic text,
  title text not null,
  data jsonb not null,
  published boolean not null default true,
  version int not null default 1,
  updated_at timestamptz not null default now()
);

-- 4) Lejátszások
create table if not exists public.attempts (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  case_id text not null references public.cases(id) on delete cascade,
  mode text not null check (mode in ('learn', 'exam', 'shift', 'review')),
  score int,
  seconds int,
  created_at timestamptz not null default now()
);

-- 5) Döntésenkénti eredmények (gyengeségtérképhez)
create table if not exists public.step_results (
  id bigserial primary key,
  attempt_id bigint references public.attempts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  case_id text not null references public.cases(id) on delete cascade,
  step_id text not null,
  choice text not null,
  result text not null check (result in ('ok', 'half', 'wrong')),
  created_at timestamptz not null default now()
);
create index if not exists step_results_user_idx on public.step_results(user_id, created_at desc);

-- 6) Ismétlési sor (Leitner-dobozok: 0 → 1 nap, 1 → 3 nap, 2 → 7 nap, 3 → 21 nap, 4 = megtanult)
create table if not exists public.reviews (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  case_id text not null references public.cases(id) on delete cascade,
  step_id text not null,
  box int not null default 0,
  due_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, case_id, step_id)
);

-- 7) Visszajelzés az esetekre (lektori megjegyzések)
create table if not exists public.feedback (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  case_id text not null references public.cases(id) on delete cascade,
  step_id text,
  body text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

-- Új felhasználó → profil
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Csatlakozás csoportkóddal (a kliens csak ezen keresztül állíthat csoportot)
create or replace function public.join_group(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  select id into gid from public.groups where join_code = upper(trim(code));
  if gid is null then raise exception 'Érvénytelen csoportkód'; end if;
  update public.profiles set group_id = gid where id = auth.uid();
  return gid;
end $$;
revoke all on function public.join_group(text) from public;
grant execute on function public.join_group(text) to authenticated;

-- Segédfüggvények az RLS-hez
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null;  -- csoportkód nélkül: minden bejelentkezett felhasználó tag
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Row Level Security
alter table public.groups enable row level security;
alter table public.profiles enable row level security;
alter table public.cases enable row level security;
alter table public.attempts enable row level security;
alter table public.step_results enable row level security;
alter table public.reviews enable row level security;
alter table public.feedback enable row level security;

drop policy if exists "profile self read" on public.profiles;
create policy "profile self read" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "profile self update" on public.profiles;
create policy "profile self update" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid())
              and group_id is not distinct from (select group_id from public.profiles where id = auth.uid()));

drop policy if exists "cases read members" on public.cases;
create policy "cases read members" on public.cases for select using (public.is_member() and (published or public.is_admin()));
drop policy if exists "cases write admin" on public.cases;
create policy "cases write admin" on public.cases for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "attempts own" on public.attempts;
create policy "attempts own" on public.attempts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "steps own" on public.step_results;
create policy "steps own" on public.step_results for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "reviews own" on public.reviews;
create policy "reviews own" on public.reviews for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "feedback insert own" on public.feedback;
create policy "feedback insert own" on public.feedback for insert with check (user_id = auth.uid() and public.is_member());
drop policy if exists "feedback read own or admin" on public.feedback;
create policy "feedback read own or admin" on public.feedback for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "feedback admin update" on public.feedback;
create policy "feedback admin update" on public.feedback for update using (public.is_admin());

-- Első csoport – a kódot írd át, mielőtt kiadod!
insert into public.groups (name, join_code) values ('Honvéd kardiológia', 'CARDIO-2026')
on conflict (join_code) do nothing;

-- Data API jogosultságok (új Supabase-projekteknél az új táblák alapból nem érhetők el; az RLS továbbra is véd)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Admin fül: admin látja mindenki eredményét és a felhasználók listáját
drop policy if exists "attempts admin read" on public.attempts;
create policy "attempts admin read" on public.attempts for select using (public.is_admin());
drop policy if exists "steps admin read" on public.step_results;
create policy "steps admin read" on public.step_results for select using (public.is_admin());
create or replace function public.admin_users()
returns table (id uuid, email text, display_name text, role text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Nincs jogosultság'; end if;
  return query
    select u.id, u.email::text, p.display_name, p.role, u.created_at, u.last_sign_in_at
    from auth.users u left join public.profiles p on p.id = u.id
    order by u.created_at;
end $$;
revoke all on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;

-- Valódi EKG-eredmények (PTB-XL kvíz)
create table if not exists public.ecg_results (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  ecg_id int not null, label text not null, pick text not null, correct boolean not null,
  created_at timestamptz not null default now()
);
alter table public.ecg_results enable row level security;
drop policy if exists "ecg own" on public.ecg_results;
create policy "ecg own" on public.ecg_results for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "ecg admin read" on public.ecg_results;
create policy "ecg admin read" on public.ecg_results for select using (public.is_admin());
grant select, insert on public.ecg_results to authenticated;
grant usage, select on sequence public.ecg_results_id_seq to authenticated;
