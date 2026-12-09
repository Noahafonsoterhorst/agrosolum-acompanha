-- AgroSolum Acompanha: tabelas do app (prefixo acomp_), sem tocar no que já existe no projeto.
create schema if not exists acomp_priv;

-- e-mails autorizados a usar o app
create table if not exists acomp_priv.permitidos (email text primary key);
insert into acomp_priv.permitidos(email) values
  ('rafaelrosaterhorst02@gmail.com'),
  ('rafael_terhorst@hotmail.com')
on conflict do nothing;

create or replace function acomp_priv.permitido() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from acomp_priv.permitidos p
                where lower(p.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function acomp_priv.permitido() from public, anon;
grant usage on schema acomp_priv to authenticated;
grant execute on function acomp_priv.permitido() to authenticated;

-- um documento por registro do app (talhões, visitas, aplicações, referências)
create table if not exists public.acomp_docs (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  colecao text not null check (colecao in ('talhoes','visitas','aplicacoes','referencias')),
  id text not null,
  dados jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (owner, colecao, id)
);
create index if not exists acomp_docs_owner_updated on public.acomp_docs(owner, updated_at);

create or replace function acomp_priv.tocar() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists acomp_docs_tocar on public.acomp_docs;
create trigger acomp_docs_tocar before insert or update on public.acomp_docs
  for each row execute function acomp_priv.tocar();

alter table public.acomp_docs enable row level security;
revoke all on public.acomp_docs from anon;
grant select, insert, update on public.acomp_docs to authenticated;

drop policy if exists acomp_docs_ler on public.acomp_docs;
create policy acomp_docs_ler on public.acomp_docs for select to authenticated
  using (owner = (select auth.uid()) and (select acomp_priv.permitido()));
drop policy if exists acomp_docs_criar on public.acomp_docs;
create policy acomp_docs_criar on public.acomp_docs for insert to authenticated
  with check (owner = (select auth.uid()) and (select acomp_priv.permitido()));
drop policy if exists acomp_docs_alterar on public.acomp_docs;
create policy acomp_docs_alterar on public.acomp_docs for update to authenticated
  using (owner = (select auth.uid()) and (select acomp_priv.permitido()))
  with check (owner = (select auth.uid()) and (select acomp_priv.permitido()));
-- sem política de DELETE: o app só marca deleted = true

-- fotos: bucket privado, cada usuário na sua pasta
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('acomp-fotos', 'acomp-fotos', false, 20971520, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists acomp_fotos_enviar on storage.objects;
create policy acomp_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'acomp-fotos' and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select acomp_priv.permitido()));
drop policy if exists acomp_fotos_ler on storage.objects;
create policy acomp_fotos_ler on storage.objects for select to authenticated
  using (bucket_id = 'acomp-fotos' and (storage.foldername(name))[1] = (select auth.uid())::text
         and (select acomp_priv.permitido()));
