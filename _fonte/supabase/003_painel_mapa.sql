-- AgroSolum Acompanha: o painel do cliente passa a receber o perímetro dos talhões, para o mapa da fazenda.
-- Mesma função de 002, só deixa de tirar 'perimetro' dos talhões. Os pontos das visitas continuam de fora.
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
    'talhoes', coalesce((select jsonb_agg(t.dados || jsonb_build_object('id', t.id)) from t), '[]'::jsonb),
    'visitas', coalesce((select jsonb_agg((v.dados - 'pontos') || jsonb_build_object('id', v.id)) from v), '[]'::jsonb),
    'aplicacoes', coalesce((select jsonb_agg(ap.dados || jsonb_build_object('id', ap.id)) from ap), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.acomp_painel(text) from public, anon;
grant execute on function public.acomp_painel(text) to authenticated;
