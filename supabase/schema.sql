-- Le juste coup : sauvegarde de la progression (à coller dans Supabase > SQL Editor > Run)
-- Une ligne par joueur connecté. Chacun ne peut lire et écrire que sa propre ligne (RLS).

create table if not exists public.progress (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.progress enable row level security;

drop policy if exists "progress: lire la sienne" on public.progress;
drop policy if exists "progress: créer la sienne" on public.progress;
drop policy if exists "progress: modifier la sienne" on public.progress;
drop policy if exists "progress: supprimer la sienne" on public.progress;

create policy "progress: lire la sienne" on public.progress
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "progress: créer la sienne" on public.progress
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "progress: modifier la sienne" on public.progress
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "progress: supprimer la sienne" on public.progress
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.progress to authenticated;
revoke all on public.progress from anon;

-- ---------------------------------------------------------------------------
-- Amis : profil public minimal (pseudo Chess.com, flamme, records), pour que les amis
-- qui suivent ce pseudo voient ta flamme. Une ligne n'existe que si le joueur a relié
-- son pseudo Chess.com et laissé « Partager ma flamme » activé (sinon elle est supprimée).
-- Personne ne peut lister la table : on ne lit que sa propre ligne, et les autres via la
-- fonction friends_lookup(), qui demande des pseudos précis et ne renvoie que la flamme et
-- les records (ni identifiant de compte, ni e-mail). Un pseudo ne peut être relié qu'à un
-- seul compte (le premier qui le relie) ; la date de mise à jour est fixée par le serveur.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  chesscom    text        not null check (chesscom ~ '^[a-z0-9_-]{2,30}$'),
  avatar      text        check (avatar is null or (length(avatar) < 400 and avatar like 'https://%')),
  flame       int         not null default 0 check (flame between 0 and 100000),
  flame_day   text        check (flame_day is null or flame_day ~ '^\d{4}-\d{2}-\d{2}$'),
  -- fin du dernier jour joué (2 h du matin, heure du joueur) : la flamme reste vivante 24 h de plus
  lit_until   timestamptz,
  flame_best  int         not null default 0 check (flame_best between 0 and 100000),
  streak_best int         not null default 0 check (streak_best between 0 and 100000),
  updated_at  timestamptz not null default now()
);
alter table public.profiles add column if not exists lit_until timestamptz;
drop index if exists profiles_chesscom_idx;
create unique index if not exists profiles_chesscom_key on public.profiles (chesscom);

create or replace function public.profiles_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before insert or update on public.profiles
  for each row execute function public.profiles_touch();

alter table public.profiles enable row level security;

drop policy if exists "profiles: lire (connectés)" on public.profiles;
drop policy if exists "profiles: lire le sien" on public.profiles;
drop policy if exists "profiles: créer le sien" on public.profiles;
drop policy if exists "profiles: modifier le sien" on public.profiles;
drop policy if exists "profiles: supprimer le sien" on public.profiles;

create policy "profiles: lire le sien" on public.profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "profiles: créer le sien" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "profiles: modifier le sien" on public.profiles
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "profiles: supprimer le sien" on public.profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.profiles to authenticated;
revoke all on public.profiles from anon;

-- Lecture des amis : seulement les pseudos demandés (30 au plus), seulement les colonnes utiles.
create or replace function public.friends_lookup(names text[])
returns table (chesscom text, avatar text, flame int, flame_day text, lit_until timestamptz, flame_best int, streak_best int)
language sql stable security definer set search_path = public as $$
  select p.chesscom, p.avatar, p.flame, p.flame_day, p.lit_until, p.flame_best, p.streak_best
  from public.profiles p
  where auth.uid() is not null
    and p.chesscom = any (select lower(n) from unnest(names[1:30]) as n)
$$;
revoke all on function public.friends_lookup(text[]) from public, anon;
grant execute on function public.friends_lookup(text[]) to authenticated;
