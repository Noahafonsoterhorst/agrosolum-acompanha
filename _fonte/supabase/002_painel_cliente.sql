-- AgroSolum Acompanha: painel do cliente (somente leitura).
-- O cliente NÃO ganha acesso à tabela acomp_docs: tudo passa por funções que filtram
-- os talhões do produtor ligado ao e-mail dele, e as visitas e aplicações desses talhões.

-- quem vê o quê: e-mail do cliente -> nome do produtor nos talhões do agrônomo (owner)
create table if not exists acomp_priv.clientes (
  owner uuid not null references auth.users(id) on delete cascade,
  email text not null,
  produtor text not null,
  criado timestamptz not null default now(),
  primary key (owner, email, produtor)
);
alter table acomp_priv.clientes enable row level security;  -- sem políticas: só as funções abaixo leem
revoke all on acomp_priv.clientes from public, anon, authenticated;

-- compara nomes de produtor sem diferença de maiúsculas e espaços
create or replace function acomp_priv.norm(x text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(btrim(coalesce(x, ''))), '\s+', ' ', 'g')
$$;

-- lista os clientes (só o agrônomo autorizado)
create or replace function public.acomp_clientes_listar()
returns table (email text, produtor text, criado timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not acomp_priv.permitido() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query select c.email, c.produtor, c.criado from acomp_priv.clientes c
    where c.owner = auth.uid() order by c.produtor, c.email;
end $$;

create or replace function public.acomp_cliente_salvar(p_email text, p_produtor text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not acomp_priv.permitido() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'e-mail inválido' using errcode = '22023'; end if;
  if btrim(coalesce(p_produtor, '')) = '' then raise exception 'produtor vazio' using errcode = '22023'; end if;
  insert into acomp_priv.clientes(owner, email, produtor)
    values (auth.uid(), lower(btrim(p_email)), btrim(p_produtor))
    on conflict do nothing;
end $$;

create or replace function public.acomp_cliente_remover(p_email text, p_produtor text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not acomp_priv.permitido() then raise exception 'sem permissão' using errcode = '42501'; end if;
  delete from acomp_priv.clientes c
    where c.owner = auth.uid() and c.email = lower(btrim(p_email)) and c.produtor = btrim(p_produtor);
end $$;

-- dados do painel. Cliente: sem parâmetro, vê os produtores ligados ao e-mail dele.
-- Agrônomo autorizado: passa p_produtor para ver o painel como o cliente vê.
create or replace function public.acomp_painel(p_produtor text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_out jsonb;
begin
  if auth.uid() is null then raise exception 'sem login' using errcode = '42501'; end if;
  if p_produtor is not null and not acomp_priv.permitido() then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  with alvo as (
    select c.owner, acomp_priv.norm(c.produtor) as prod from acomp_priv.clientes c
      where p_produtor is null and v_email <> '' and c.email = v_email
    union
    select auth.uid(), acomp_priv.norm(p_produtor) where p_produtor is not null
  ),
  t as (
    select d.owner, d.id, d.dados from public.acomp_docs d
      join alvo a on a.owner = d.owner and acomp_priv.norm(d.dados ->> 'produtor') = a.prod
      where d.colecao = 'talhoes' and not d.deleted
  ),
  v as (
    select d.id, d.dados from public.acomp_docs d
      join t on t.owner = d.owner and d.dados ->> 'talhaoId' = t.id
      where d.colecao = 'visitas' and not d.deleted
  ),
  ap as (
    select d.id, d.dados from public.acomp_docs d
      join t on t.owner = d.owner and d.dados ->> 'talhaoId' = t.id
      where d.colecao = 'aplicacoes' and not d.deleted
  )
  select jsonb_build_object(
    'gerado', now(),
    'produtores', coalesce((select jsonb_agg(distinct t.dados ->> 'produtor') from t), '[]'::jsonb),
    'talhoes', coalesce((select jsonb_agg((t.dados - 'perimetro') || jsonb_build_object('id', t.id)) from t), '[]'::jsonb),
    'visitas', coalesce((select jsonb_agg((v.dados - 'pontos') || jsonb_build_object('id', v.id)) from v), '[]'::jsonb),
    'aplicacoes', coalesce((select jsonb_agg(ap.dados || jsonb_build_object('id', ap.id)) from ap), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

revoke all on function acomp_priv.norm(text) from public, anon;
revoke all on function public.acomp_clientes_listar() from public, anon;
revoke all on function public.acomp_cliente_salvar(text, text) from public, anon;
revoke all on function public.acomp_cliente_remover(text, text) from public, anon;
revoke all on function public.acomp_painel(text) from public, anon;
grant execute on function public.acomp_clientes_listar() to authenticated;
grant execute on function public.acomp_cliente_salvar(text, text) to authenticated;
grant execute on function public.acomp_cliente_remover(text, text) to authenticated;
grant execute on function public.acomp_painel(text) to authenticated;
