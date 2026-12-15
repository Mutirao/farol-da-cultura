-- ADR-0013 / docs/contrato-schema-org-v1.md: contrato de leitura da agenda pública em JSON-LD
-- (schema.org). O modelo relacional segue sendo a fonte de verdade; estas funções só projetam.
--
-- * RPCs `security invoker`: a RLS de eventos/espacos/eventos_datas/... continua decidindo o que
--   é público; não há filtro `publicado` duplicado aqui.
-- * Auxiliares no schema `jsonld`, que o PostgREST não expõe (`schemas` em config.toml): o `anon`
--   não enxerga `private` e não queremos um endpoint por normalizador em `public`.
-- * Só colunas que já existem. Propriedade que o vocabulário não tem vai com prefixo `farol:`;
--   ausência vira propriedade omitida (nunca 0, false ou "" presumidos).

create schema jsonld;
comment on schema jsonld is 'Auxiliares do contrato JSON-LD (ADR-0013); não exposto pela API.';
grant usage on schema jsonld to anon, authenticated;

-- Contexto dos três feeds. `@base` faz o `@id` relativo ("evento/12") ser a URL da página no app web.
create function jsonld.contexto()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    '@vocab', 'https://schema.org/',
    '@base', 'https://farol.app.br/',
    'farol', 'https://farol.app.br/ns#',
    'subEvent', jsonb_build_object('@container', '@set'),
    'about', jsonb_build_object('@container', '@set'),
    'amenityFeature', jsonb_build_object('@container', '@set')
  )
$$;

-- Valor em reais só quando o texto inteiro é um valor ("R$ 10,00", "R$ 1.234,50"). Faixa, texto
-- extra ("R$ 40,00 (material incluído)") e número sem moeda não viram preço: ficam só na descrição.
create function jsonld.preco(p_texto text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_texto ~* '^\s*R\$\s*(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?\s*$'
    then replace(replace(regexp_replace(p_texto, '[^0-9,.]', '', 'g'), '.', ''), ',', '.')::numeric
  end
$$;

-- Idade mínima da classificação indicativa (0 = livre; 10/12/14/16/18). Texto fora desse formato
-- ("Livre (menores de 10 acompanhados)") devolve null: classificação ambígua é omitida.
create function jsonld.idade_minima(p_texto text)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_texto ~* '^\s*(livre(\s+para\s+todos(\s+os\s+p[uú]blicos)?)?|l|todos(\s+os\s+p[uú]blicos)?)\s*$' then 0
    when p_texto ~* '^\s*(\+|a\s+partir\s+de\s+)?(10|12|14|16|18)\s*(\+|anos?)?\s*$'
    then substring(p_texto from '(10|12|14|16|18)')::smallint
  end
$$;

-- Subtipo schema.org de Event pela categoria; null quando o nome não tem equivalente.
create function jsonld.tipo_evento(p_categoria text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_categoria ~* '^\s*m[uú]sica' then 'MusicEvent'
    when p_categoria ~* '^\s*teatro' then 'TheaterEvent'
    when p_categoria ~* '^\s*dan[cç]a' then 'DanceEvent'
    when p_categoria ~* '^\s*(cinema|audiovisual)' then 'ScreeningEvent'
    when p_categoria ~* '^\s*(exposi[cç][aã]o|artes\s+visuais)' then 'ExhibitionEvent'
    when p_categoria ~* '^\s*(forma[cç][aã]o|curso|oficina|a[cç][aã]o\s+educativa)' then 'EducationEvent'
    when p_categoria ~* '^\s*esporte' then 'SportsEvent'
    when p_categoria ~* '^\s*literatura' then 'LiteraryEvent'
  end
$$;

-- ISO 8601 com o deslocamento do fuso da instância ("2026-12-14T19:00:00-03:00"). Sem fuso
-- conhecido (fonte sem instância, ou nome de fuso inválido) devolve o instante em UTC ("...Z"):
-- é correto e não presume fuso; um fuso mal cadastrado não pode derrubar o feed inteiro.
create function jsonld.instante(p_instante timestamptz, p_fuso text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_seg integer;
begin
  if p_instante is null then
    return null;
  end if;
  if p_fuso is not null then
    begin
      v_seg := extract(epoch from (p_instante at time zone p_fuso) - (p_instante at time zone 'UTC'))::integer;
      return to_char(p_instante at time zone p_fuso, 'YYYY-MM-DD"T"HH24:MI:SS')
        || case when v_seg < 0 then '-' else '+' end
        || to_char(abs(v_seg) / 3600, 'FM00') || ':' || to_char(abs(v_seg) % 3600 / 60, 'FM00');
    exception when invalid_parameter_value then
      null;
    end;
  end if;
  return to_char(p_instante at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
end
$$;

revoke all on all functions in schema jsonld from public;
grant execute on all functions in schema jsonld to anon, authenticated;

-- Eventos publicados. Paginação por keyset: `p_apos` é o último `eventos.id` já recebido; o
-- feed traz `farol:proximo` (o último id da página) enquanto houver mais, e não traz na última.
-- Cada ocorrência vem em `subEvent`, com `location` só se o espaço for público (RLS).
create function public.agenda_eventos_jsonld(p_apos bigint default 0, p_limite integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with lim as (
    select least(greatest(coalesce(p_limite, 100), 1), 500) as n
  ),
  pagina as (
    select e.*
    from public.eventos e
    where e.id > coalesce(p_apos, 0)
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
  end
$$;

-- Espaços publicados, com a mesma paginação. Endereço, coordenada e acessibilidade só aparecem
-- quando existem (sem coordenada não há `geo`; nunca 0,0).
create function public.agenda_espacos_jsonld(p_apos bigint default 0, p_limite integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with lim as (
    select least(greatest(coalesce(p_limite, 100), 1), 500) as n
  ),
  pagina as (
    select s.*
    from public.espacos s
    where s.id > coalesce(p_apos, 0)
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
  end
$$;

-- Categorias (poucas dezenas): sem paginação.
create function public.agenda_categorias_jsonld()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    '@context', jsonld.contexto(),
    'farol:contrato', 'v1',
    '@graph',
      jsonb_build_array(jsonb_build_object(
        '@id', 'categorias', '@type', 'DefinedTermSet', 'name', 'Categorias da agenda'))
      || coalesce((
        select jsonb_agg(jsonb_build_object(
          '@id', 'categoria/' || c.id,
          '@type', 'DefinedTerm',
          'name', c.nome,
          'inDefinedTermSet', jsonb_build_object('@id', 'categorias')
        ) order by c.id)
        from public.categorias c
      ), '[]'::jsonb)
  )
$$;

comment on function public.agenda_eventos_jsonld(bigint, integer) is
  'Agenda pública em JSON-LD schema.org (contrato v1, ADR-0013). Eventos com ocorrências em subEvent; paginação por keyset: repita com p_apos = "farol:proximo" até ele sumir.';
comment on function public.agenda_espacos_jsonld(bigint, integer) is
  'Espaços públicos em JSON-LD schema.org (contrato v1, ADR-0013), com a mesma paginação de agenda_eventos_jsonld.';
comment on function public.agenda_categorias_jsonld() is
  'Categorias da agenda como DefinedTerm em JSON-LD schema.org (contrato v1, ADR-0013).';

revoke all on function public.agenda_eventos_jsonld(bigint, integer) from public;
revoke all on function public.agenda_espacos_jsonld(bigint, integer) from public;
revoke all on function public.agenda_categorias_jsonld() from public;
grant execute on function public.agenda_eventos_jsonld(bigint, integer) to anon, authenticated;
grant execute on function public.agenda_espacos_jsonld(bigint, integer) to anon, authenticated;
grant execute on function public.agenda_categorias_jsonld() to anon, authenticated;
