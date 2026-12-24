-- ADR-0015 / docs/contrato-schema-org-v1.md §9: recorte por organização no contrato de leitura
-- JSON-LD (contrato v1.1, aditivo).
--
-- * `public.organizacoes` guarda só configuração: o slug, o nome e o recorte (instâncias,
--   municípios e procedências). Leitura pública; escrita só por migração ou `service_role`.
--   Esta migração não cadastra organização nenhuma: `farol`, `rede` etc. ficam para a T6.
-- * As três RPCs ganham `p_org text default null`. As versões v1 são removidas (drop + create),
--   para o PostgREST não ver duas sobrecargas candidatas à mesma chamada.
-- * Sem `p_org` o corpo é o do v1 (20261215000100) e a saída é a mesma, byte a byte.
-- * Com `p_org`: organização inexistente é erro 22023, nunca a agenda inteira; recorte sem
--   nenhuma dimensão preenchida devolve `@graph` vazio. A resposta leva `farol:contrato`
--   "v1.1" e `farol:org`.
-- * As RPCs continuam `security invoker`: a RLS decide o que é público, também dentro do recorte.

create table public.organizacoes (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  nome text not null check (btrim(nome) <> ''),
  instancias text[] not null default '{}',
  municipios text[] not null default '{}',
  procedencias text[] not null default '{}'
);

comment on table public.organizacoes is
  'Organizações do kit soberano e o recorte da agenda de cada uma (ADR-0015). Dimensões preenchidas se combinam por E; dimensão vazia não restringe; recorte sem dimensão nenhuma é vazio.';
comment on column public.organizacoes.instancias is
  'Slugs de eventos.fonte (normalmente instancias_oficiais.slug). Vazio: qualquer fonte.';
comment on column public.organizacoes.municipios is
  'espacos.municipio, comparado sem caixa e sem espaço nas pontas. Vale por ocorrência. Vazio: qualquer município.';
comment on column public.organizacoes.procedencias is
  'Slugs de eventos.procedencia (dono ou subsite no Mapa). Vazio: qualquer procedência.';

revoke all on public.organizacoes from public, anon, authenticated, service_role;
grant select on public.organizacoes to anon, authenticated;
grant select, insert, update, delete on public.organizacoes to service_role;

alter table public.organizacoes enable row level security;

create policy organizacoes_leitura_publica on public.organizacoes
  for select to anon, authenticated
  using (true);

-- Organização do recorte. Sem `p_org` devolve null (caminho v1); slug inexistente é erro.
create function jsonld.organizacao(p_org text)
returns public.organizacoes
language plpgsql
stable
set search_path = ''
as $$
declare
  v_org public.organizacoes;
begin
  if p_org is null then
    return null;
  end if;
  select o.* into v_org from public.organizacoes o where o.id = p_org;
  if not found then
    raise exception using
      errcode = '22023',
      message = format('organização inexistente: %s', p_org),
      hint = 'Use um id de public.organizacoes, ou omita p_org para a agenda inteira (v1).';
  end if;
  return v_org;
end
$$;

-- Município de um espaço dentro do recorte. Sem municípios no recorte, qualquer um vale (até
-- ocorrência sem espaço); com municípios, espaço sem município ou não público fica fora.
create function jsonld.municipio_no_recorte(p_municipio text, p_org public.organizacoes)
returns boolean
language sql
stable
set search_path = ''
as $$
  select cardinality(p_org.municipios) = 0
    or coalesce(lower(btrim(p_municipio)) in (select lower(btrim(m)) from unnest(p_org.municipios) m), false)
$$;

-- Evento dentro do recorte: ao menos uma dimensão preenchida, e todas as preenchidas casam. O
-- município casa quando alguma ocorrência é num espaço público do recorte.
create function jsonld.evento_no_recorte(
  p_evento bigint, p_fonte text, p_procedencia text, p_org public.organizacoes)
returns boolean
language sql
stable
set search_path = ''
as $$
  select cardinality(p_org.instancias) + cardinality(p_org.municipios) + cardinality(p_org.procedencias) > 0
    and (cardinality(p_org.instancias) = 0 or coalesce(p_fonte = any(p_org.instancias), false))
    and (cardinality(p_org.procedencias) = 0 or coalesce(p_procedencia = any(p_org.procedencias), false))
    and (cardinality(p_org.municipios) = 0 or exists (
      select 1
      from public.eventos_datas d
      join public.espacos s on s.id = d.espaco_id
      where d.evento_id = p_evento and jsonld.municipio_no_recorte(s.municipio, p_org)))
$$;

revoke all on function jsonld.organizacao(text) from public;
revoke all on function jsonld.municipio_no_recorte(text, public.organizacoes) from public;
revoke all on function jsonld.evento_no_recorte(bigint, text, text, public.organizacoes) from public;
grant execute on function jsonld.organizacao(text) to anon, authenticated;
grant execute on function jsonld.municipio_no_recorte(text, public.organizacoes) to anon, authenticated;
grant execute on function jsonld.evento_no_recorte(bigint, text, text, public.organizacoes) to anon, authenticated;

drop function public.agenda_eventos_jsonld(bigint, integer);
drop function public.agenda_espacos_jsonld(bigint, integer);
drop function public.agenda_categorias_jsonld();

-- Eventos publicados (corpo do v1). Com `p_org`, só eventos do recorte, com a mesma paginação
-- por keyset; com municípios no recorte, `subEvent` só traz as ocorrências desses municípios.
create function public.agenda_eventos_jsonld(
  p_apos bigint default 0, p_limite integer default 100, p_org text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with lim as (
    select least(greatest(coalesce(p_limite, 100), 1), 500) as n
  ),
  org as (
    select jsonld.organizacao(p_org) as o
  ),
  pagina as (
    select e.*
    from public.eventos e
    cross join org
    where e.id > coalesce(p_apos, 0)
      and (p_org is null or jsonld.evento_no_recorte(e.id, e.fonte, e.procedencia, org.o))
    order by e.id
    limit (select n + 1 from lim)
  ),
  corte as (
    select * from pagina order by id limit (select n from lim)
  ),
  nos as (
    select
      c.id,
      jsonb_strip_nulls(jsonb_build_object(
        '@id', 'evento/' || c.id,
        '@type', coalesce(tp.tipo, 'Event'),
        'name', c.nome,
        'description', tx.descricao,
        'disambiguatingDescription', tx.resumo,
        'image', c.imagem_url,
        'identifier', jsonb_build_object(
          '@type', 'PropertyValue', 'propertyID', coalesce(i.base, c.fonte), 'value', c.id_externo),
        'about', cat.refs,
        'audience', case when ida.n is not null
          then jsonb_build_object('@type', 'PeopleAudience', 'suggestedMinAge', ida.n) end,
        'farol:fonte', c.fonte,
        'farol:procedencia', c.procedencia,
        'farol:procedenciaNome', c.procedencia_nome,
        'farol:destaque', c.destaque,
        'subEvent', oc.itens
      )) as no
    from corte c
    cross join org
    left join public.instancias_oficiais i on i.slug = c.fonte
    cross join lateral (
      select
        coalesce(nullif(btrim(c.descricao_longa), ''), nullif(btrim(c.descricao_curta), '')) as descricao,
        case when nullif(btrim(c.descricao_longa), '') is not null
          then nullif(btrim(c.descricao_curta), '') end as resumo
    ) tx
    cross join lateral (select jsonld.idade_minima(c.classificacao_etaria) as n) ida
    left join lateral (
      select jsonb_agg(jsonb_build_object('@id', 'categoria/' || ec.categoria_id) order by ec.categoria_id) as refs
      from public.eventos_categorias ec
      where ec.evento_id = c.id
    ) cat on true
    left join lateral (
      -- Um único subtipo mapeável decide; categorias que divergem (ou sem equivalente) ficam em Event.
      select case when count(distinct x.tipo) = 1 then min(x.tipo) end as tipo
      from public.eventos_categorias ec
      join public.categorias ca on ca.id = ec.categoria_id
      cross join lateral (select jsonld.tipo_evento(ca.nome) as tipo) x
      where ec.evento_id = c.id and x.tipo is not null
    ) tp on true
    left join lateral (
      select jsonb_agg(
        jsonb_build_object(
          '@id', 'evento/' || c.id || '#data-' || d.id,
          '@type', 'Event',
          'startDate', jsonld.instante(d.inicio, i.fuso),
          'endDate', jsonld.instante(d.fim, i.fuso),
          'location', case when s.id is not null then jsonb_build_object('@id', 'espaco/' || s.id) end,
          'isAccessibleForFree', d.gratuito,
          'offers', case when nullif(btrim(d.preco), '') is not null then jsonb_build_object(
            '@type', 'Offer',
            'price', jsonld.preco(d.preco),
            'priceCurrency', case when jsonld.preco(d.preco) is not null then 'BRL' end,
            'description', btrim(d.preco)) end
        ) order by d.inicio, d.id
      ) as itens
      from public.eventos_datas d
      left join public.espacos s on s.id = d.espaco_id
      where d.evento_id = c.id
        and (p_org is null or jsonld.municipio_no_recorte(s.municipio, org.o))
    ) oc on true
  )
  select jsonb_build_object(
    '@context', jsonld.contexto(),
    'farol:contrato', 'v1',
    '@graph', coalesce((select jsonb_agg(no order by id) from nos), '[]'::jsonb)
  ) || case
    when (select count(*) from pagina) > (select n from lim)
    then jsonb_build_object('farol:proximo', (select max(id) from corte))
    else '{}'::jsonb
  end || case
    when p_org is not null
    then jsonb_build_object('farol:contrato', 'v1.1', 'farol:org', (select (org.o).id from org))
    else '{}'::jsonb
  end
$$;

-- Espaços publicados (corpo do v1). Com `p_org`, só os espaços onde há ocorrência do recorte:
-- exatamente os que o feed de eventos da mesma organização referencia em `location`.
create function public.agenda_espacos_jsonld(
  p_apos bigint default 0, p_limite integer default 100, p_org text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with lim as (
    select least(greatest(coalesce(p_limite, 100), 1), 500) as n
  ),
  org as (
    select jsonld.organizacao(p_org) as o
  ),
  pagina as (
    select s.*
    from public.espacos s
    cross join org
    where s.id > coalesce(p_apos, 0)
      and (p_org is null or (
        jsonld.municipio_no_recorte(s.municipio, org.o)
        and exists (
          select 1
          from public.eventos_datas d
          join public.eventos e on e.id = d.evento_id
          where d.espaco_id = s.id and jsonld.evento_no_recorte(e.id, e.fonte, e.procedencia, org.o))))
    order by s.id
    limit (select n + 1 from lim)
  ),
  corte as (
    select * from pagina order by id limit (select n from lim)
  ),
  nos as (
    select
      c.id,
      jsonb_strip_nulls(jsonb_build_object(
        '@id', 'espaco/' || c.id,
        '@type', 'Place',
        'name', c.nome,
        'description', nullif(btrim(c.descricao), ''),
        'address', case when nullif(btrim(c.endereco), '') is not null or nullif(btrim(c.municipio), '') is not null
          then jsonb_build_object(
            '@type', 'PostalAddress',
            'streetAddress', nullif(btrim(c.endereco), ''),
            'addressLocality', nullif(btrim(c.municipio), ''),
            'addressCountry', 'BR') end,
        'geo', case when c.latitude is not null
          then jsonb_build_object('@type', 'GeoCoordinates', 'latitude', c.latitude, 'longitude', c.longitude) end,
        'amenityFeature', ac.itens,
        'identifier', jsonb_build_object(
          '@type', 'PropertyValue', 'propertyID', coalesce(i.base, c.fonte), 'value', c.id_externo),
        'farol:fonte', c.fonte
      )) as no
    from corte c
    left join public.instancias_oficiais i on i.slug = c.fonte
    left join lateral (
      select jsonb_agg(
        jsonb_build_object('@type', 'LocationFeatureSpecification', 'name', a.rotulo, 'value', true)
        order by a.ord
      ) as itens
      from unnest(c.acessibilidade_fisica) with ordinality as a(rotulo, ord)
      where nullif(btrim(a.rotulo), '') is not null
    ) ac on true
  )
  select jsonb_build_object(
    '@context', jsonld.contexto(),
    'farol:contrato', 'v1',
    '@graph', coalesce((select jsonb_agg(no order by id) from nos), '[]'::jsonb)
  ) || case
    when (select count(*) from pagina) > (select n from lim)
    then jsonb_build_object('farol:proximo', (select max(id) from corte))
    else '{}'::jsonb
  end || case
    when p_org is not null
    then jsonb_build_object('farol:contrato', 'v1.1', 'farol:org', (select (org.o).id from org))
    else '{}'::jsonb
  end
$$;

-- Categorias (corpo do v1, sem paginação). Com `p_org`, só as categorias de algum evento do
-- recorte; sem nenhuma, `@graph` vazio (nem o DefinedTermSet).
create function public.agenda_categorias_jsonld(p_org text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with org as (
    select jsonld.organizacao(p_org) as o
  ),
  termos as (
    select jsonb_agg(jsonb_build_object(
      '@id', 'categoria/' || c.id,
      '@type', 'DefinedTerm',
      'name', c.nome,
      'inDefinedTermSet', jsonb_build_object('@id', 'categorias')
    ) order by c.id) as itens
    from public.categorias c
    cross join org
    where p_org is null or exists (
      select 1
      from public.eventos_categorias ec
      join public.eventos e on e.id = ec.evento_id
      where ec.categoria_id = c.id and jsonld.evento_no_recorte(e.id, e.fonte, e.procedencia, org.o))
  )
  select jsonb_build_object(
    '@context', jsonld.contexto(),
    'farol:contrato', 'v1',
    '@graph', case
      when p_org is null or (select itens from termos) is not null
      then jsonb_build_array(jsonb_build_object(
          '@id', 'categorias', '@type', 'DefinedTermSet', 'name', 'Categorias da agenda'))
        || coalesce((select itens from termos), '[]'::jsonb)
      else '[]'::jsonb
    end
  ) || case
    when p_org is not null
    then jsonb_build_object('farol:contrato', 'v1.1', 'farol:org', (select (org.o).id from org))
    else '{}'::jsonb
  end
$$;

comment on function public.agenda_eventos_jsonld(bigint, integer, text) is
  'Agenda pública em JSON-LD schema.org (contrato v1.1, ADR-0013/ADR-0015). Eventos com ocorrências em subEvent; paginação por keyset: repita com p_apos = "farol:proximo" até ele sumir. p_org recorta pela organização; sem ele a saída é a do v1.';
comment on function public.agenda_espacos_jsonld(bigint, integer, text) is
  'Espaços públicos em JSON-LD schema.org (contrato v1.1), com a mesma paginação de agenda_eventos_jsonld. Com p_org, só espaços com ocorrência do recorte.';
comment on function public.agenda_categorias_jsonld(text) is
  'Categorias da agenda como DefinedTerm em JSON-LD schema.org (contrato v1.1). Com p_org, só categorias de eventos do recorte.';

revoke all on function public.agenda_eventos_jsonld(bigint, integer, text) from public;
revoke all on function public.agenda_espacos_jsonld(bigint, integer, text) from public;
revoke all on function public.agenda_categorias_jsonld(text) from public;
grant execute on function public.agenda_eventos_jsonld(bigint, integer, text) to anon, authenticated;
grant execute on function public.agenda_espacos_jsonld(bigint, integer, text) to anon, authenticated;
grant execute on function public.agenda_categorias_jsonld(text) to anon, authenticated;
