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
