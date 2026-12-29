-- ADR-0015 / docs/contrato-schema-org-v1.md §9 — recorte por organização (contrato v1.1):
-- privilégios de public.organizacoes, sobrecarga única das RPCs, saída sem p_org idêntica à do
-- v1 (cópia literal das funções de 20261215000100 em pg_temp), recorte por instância,
-- procedência e município, organização inexistente, recorte vazio e paginação com p_org.
-- Os dados usam fontes 't21-*' e organizações 't21-*' criadas aqui; nada sobrevive ao rollback.

begin;
select plan(52);

-- Cópia literal do v1 (20261215000100_contrato_jsonld.sql), para comparar byte a byte.
create function pg_temp.v1_eventos(p_apos bigint default 0, p_limite integer default 100)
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
create function pg_temp.v1_espacos(p_apos bigint default 0, p_limite integer default 100)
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
create function pg_temp.v1_categorias()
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

-- Estrutura e privilégios (10 testes).
select has_table('public', 'organizacoes', 'a tabela de organizações existe');
select has_function('public', 'agenda_eventos_jsonld', array['bigint', 'integer', 'text'], 'eventos aceita p_org');
select has_function('public', 'agenda_espacos_jsonld', array['bigint', 'integer', 'text'], 'espaços aceita p_org');
select has_function('public', 'agenda_categorias_jsonld', array['text'], 'categorias aceita p_org');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'agenda\_%\_jsonld' and not p.prosecdef),
  3::bigint, 'uma só versão de cada RPC, security invoker: o PostgREST não vê sobrecarga ambígua');
select ok((select relrowsecurity from pg_class where oid = 'public.organizacoes'::regclass),
  'organizacoes tem RLS');
select table_privs_are('public', 'organizacoes', 'anon', array['SELECT'], 'anon só lê organizacoes');
select table_privs_are('public', 'organizacoes', 'authenticated', array['SELECT'],
  'authenticated só lê organizacoes');
select function_privs_are('public', 'agenda_eventos_jsonld', array['bigint', 'integer', 'text'], 'anon',
  array['EXECUTE'], 'anon executa a RPC de eventos com p_org');
create role t21_sem_grants nologin;
select ok(
  not has_function_privilege('t21_sem_grants', 'public.agenda_categorias_jsonld(text)', 'execute'),
  'a execução não ficou aberta a qualquer papel por herança de PUBLIC');

-- Dados de teste, gravados como dono das tabelas. Ordem dos ids: ea1 < eb1 < eoculto < ea2 < ec1,
-- para a paginação de t21-org-a ter de pular eventos fora do recorte.
select set_config('pgtap.base_ev', (select coalesce(max(id), 0) from public.eventos)::text, true);
select set_config('pgtap.base_es', (select coalesce(max(id), 0) from public.espacos)::text, true);

insert into public.organizacoes (id, nome, instancias, municipios, procedencias)
values
  ('t21-org-a', 'Organização A', array['t21-a'], '{}', '{}'),
  ('t21-org-b', 'Organização B', array['t21-b'], '{}', '{}'),
  ('t21-org-proc', 'Organização por procedência', '{}', '{}', array['t21-proc']),
  ('t21-org-sobral', 'Organização de Sobral', array['t21-a', 't21-b'], array['  SOBRAL '], '{}'),
  ('t21-org-vazia', 'Organização sem recorte', '{}', '{}', '{}');

insert into public.categorias (nome) values ('Música'), ('Teatro'), ('Dança') on conflict (nome) do nothing;

insert into public.espacos (fonte, id_externo, nome, municipio, publicado)
values
  ('t21-a', 'sa', 'Espaço em Sobral', 'Sobral', true),
  ('t21-a', 'sb', 'Espaço no Crato', 'Crato', true),
  ('t21-c', 'sc', 'Outro espaço em Sobral', 'Sobral', true),
  ('t21-a', 'sd', 'Espaço oculto', 'Sobral', false);

insert into public.eventos (fonte, id_externo, nome, publicado, procedencia, procedencia_nome)
values
  ('t21-a', 'ea1', 'Evento A1', true, 't21-proc', 'Procedência T21'),
  ('t21-b', 'eb1', 'Evento B1', true, 't21-proc', 'Procedência T21'),
  ('t21-a', 'eoculto', 'Evento oculto', false, 't21-proc', 'Procedência T21'),
  ('t21-a', 'ea2', 'Evento A2', true, null, null),
  ('t21-c', 'ec1', 'Evento C1', true, null, null);

insert into public.eventos_categorias (evento_id, categoria_id)
select e.id, c.id from public.eventos e
join public.categorias c on (e.id_externo = 'ea1' and c.nome = 'Música')
  or (e.id_externo = 'eb1' and c.nome = 'Teatro')
  or (e.id_externo = 'eoculto' and c.nome = 'Dança')
where e.fonte like 't21-%';

insert into public.eventos_datas (evento_id, espaco_id, id_externo, inicio)
select e.id, s.id, v.ext, v.inicio::timestamptz
from (values
  ('ea1', 'sa', 'd1', '2030-07-01T22:00:00Z'),
  ('ea1', 'sb', 'd2', '2030-07-02T22:00:00Z'),
  ('eb1', 'sa', 'd1', '2030-07-03T22:00:00Z'),
  ('eoculto', 'sa', 'd1', '2030-07-04T22:00:00Z'),
  ('ea2', 'sb', 'd1', '2030-07-05T22:00:00Z'),
  ('ea2', 'sd', 'd2', '2030-07-06T22:00:00Z'),
  ('ec1', 'sc', 'd1', '2030-07-07T22:00:00Z')
) as v(evento, espaco, ext, inicio)
join public.eventos e on e.id_externo = v.evento and e.fonte like 't21-%'
join public.espacos s on s.id_externo = v.espaco and s.fonte like 't21-%';

-- @id esperados.
create function pg_temp.ev(p text) returns text language sql stable as $f$
  select 'evento/' || id from public.eventos where id_externo = p and fonte like 't21-%'
$f$;
create function pg_temp.es(p text) returns text language sql stable as $f$
  select 'espaco/' || id from public.espacos where id_externo = p and fonte like 't21-%'
$f$;
create function pg_temp.ids(p_saida jsonb) returns text[] language sql immutable as $f$
  select coalesce(array_agg(g ->> '@id' order by o), '{}') from jsonb_array_elements(p_saida -> '@graph') with ordinality x(g, o)
$f$;

set local role anon;

-- Leitura e escrita de organizacoes como anon (5 testes).
select is((select count(*) from public.organizacoes where id like 't21-%'), 5::bigint,
  'anon lê a configuração das organizações');
select throws_ok($$insert into public.organizacoes (id, nome) values ('t21-intrusa', 'Intrusa')$$,
  '42501', null, 'anon não cria organização');
select throws_ok($$update public.organizacoes set instancias = '{}' where id = 't21-org-a'$$,
  '42501', null, 'anon não muda recorte');
select throws_ok($$delete from public.organizacoes where id = 't21-org-a'$$,
  '42501', null, 'anon não apaga organização');
reset role;
set local role authenticated;
select throws_ok($$insert into public.organizacoes (id, nome) values ('t21-intrusa', 'Intrusa')$$,
  '42501', null, 'authenticated não cria organização');
reset role;
set local role anon;

-- (b) Sem p_org a saída é a do v1, byte a byte (10 testes).
select is(md5(public.agenda_eventos_jsonld()::text), md5(pg_temp.v1_eventos()::text),
  'eventos sem argumentos = v1 (agenda inteira, primeira página)');
select is(md5(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 2)::text),
  md5(pg_temp.v1_eventos(current_setting('pgtap.base_ev')::bigint, 2)::text),
  'eventos com p_apos e p_limite = v1, inclusive farol:proximo');
select is(md5(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 100, null)::text),
  md5(pg_temp.v1_eventos(current_setting('pgtap.base_ev')::bigint, 100)::text),
  'p_org nulo explícito = v1');
select is(md5(public.agenda_espacos_jsonld()::text), md5(pg_temp.v1_espacos()::text),
  'espaços sem argumentos = v1');
select is(md5(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint, 2)::text),
  md5(pg_temp.v1_espacos(current_setting('pgtap.base_es')::bigint, 2)::text),
  'espaços com p_apos e p_limite = v1');
select is(md5(public.agenda_categorias_jsonld()::text), md5(pg_temp.v1_categorias()::text),
  'categorias sem argumentos = v1');
select is(public.agenda_eventos_jsonld() ->> 'farol:contrato', 'v1', 'sem p_org o feed continua declarando v1');
select ok(not (public.agenda_eventos_jsonld() ? 'farol:org'), 'sem p_org não há farol:org');
select is(jsonb_array_length(pg_temp.v1_eventos(current_setting('pgtap.base_ev')::bigint) -> '@graph'), 4,
  'a comparação cobre os dados deste teste (4 eventos publicados t21)');
select isnt(
  md5(jsonb_set(pg_temp.v1_eventos(current_setting('pgtap.base_ev')::bigint), '{@graph,0,subEvent,0,startDate}',
    to_jsonb(replace(pg_temp.v1_eventos(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,subEvent,0,startDate}',
      ':00:00Z', ':00:01Z')))::text),
  md5(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint)::text),
  'a comparação acusa um segundo de diferença numa ocorrência');

-- (a) p_org devolve só os eventos do recorte (7 testes).
select is(pg_temp.ids(public.agenda_eventos_jsonld(p_org => 't21-org-a')),
  array[pg_temp.ev('ea1'), pg_temp.ev('ea2')], 'recorte por instância: só ea1 e ea2 (o oculto não vaza)');
select is(pg_temp.ids(public.agenda_eventos_jsonld(p_org => 't21-org-b')),
  array[pg_temp.ev('eb1')], 'outra instância, outro recorte');
select is(pg_temp.ids(public.agenda_eventos_jsonld(p_org => 't21-org-proc')),
  array[pg_temp.ev('ea1'), pg_temp.ev('eb1')], 'recorte por procedência atravessa instâncias');
select is(pg_temp.ids(public.agenda_eventos_jsonld(p_org => 't21-org-sobral')),
  array[pg_temp.ev('ea1'), pg_temp.ev('eb1')],
  'instâncias E município: ec1 (Sobral, outra fonte) e ea2 (Crato) ficam fora');
select is(public.agenda_eventos_jsonld(p_org => 't21-org-sobral') #> '{@graph,0,subEvent}',
  jsonb_build_array(public.agenda_eventos_jsonld(p_org => 't21-org-a') #> '{@graph,0,subEvent,0}'),
  'com município no recorte, subEvent só traz a ocorrência de Sobral');
select is(public.agenda_eventos_jsonld(p_org => 't21-org-a') ->> 'farol:org', 't21-org-a',
  'com p_org a resposta diz a organização');
select is(public.agenda_eventos_jsonld(p_org => 't21-org-a') ->> 'farol:contrato', 'v1.1',
  'com p_org a resposta declara v1.1');

-- (e) Evento em dois recortes: mesmo @id, mesmo nó (2 testes).
select is(public.agenda_eventos_jsonld(p_org => 't21-org-a') #>> '{@graph,0,@id}',
  public.agenda_eventos_jsonld(p_org => 't21-org-proc') #>> '{@graph,0,@id}',
  'ea1 tem o mesmo @id nos recortes A e procedência');
select is(public.agenda_eventos_jsonld(p_org => 't21-org-a') #> '{@graph,0}',
  public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,0}',
  'e o nó do recorte é o mesmo do feed sem p_org');

-- (f) Paginação por keyset com p_org (4 testes).
select is(pg_temp.ids(public.agenda_eventos_jsonld(0, 1, 't21-org-a')), array[pg_temp.ev('ea1')],
  'p_limite corta a página do recorte');
select is('evento/' || (public.agenda_eventos_jsonld(0, 1, 't21-org-a') ->> 'farol:proximo'), pg_temp.ev('ea1'),
  'farol:proximo é o último id da página do recorte');
select is(pg_temp.ids(public.agenda_eventos_jsonld(
    (public.agenda_eventos_jsonld(0, 1, 't21-org-a') ->> 'farol:proximo')::bigint, 1, 't21-org-a')),
  array[pg_temp.ev('ea2')], 'p_apos continua no recorte, pulando eb1 e o oculto');
select is(public.agenda_eventos_jsonld(
    (public.agenda_eventos_jsonld(0, 1, 't21-org-a') ->> 'farol:proximo')::bigint, 1, 't21-org-a') -> 'farol:proximo',
  null, 'a última página do recorte não traz farol:proximo');

-- (c) Organização inexistente é erro, nunca a agenda inteira (4 testes).
select throws_ok($$select public.agenda_eventos_jsonld(p_org => 't21-nao-existe')$$,
  '22023', 'organização inexistente: t21-nao-existe', 'eventos: org inexistente levanta erro');
select throws_ok($$select public.agenda_eventos_jsonld(9223372036854775807, 100, 't21-nao-existe')$$,
  '22023', 'organização inexistente: t21-nao-existe', 'o erro vem mesmo numa página vazia');
select throws_ok($$select public.agenda_espacos_jsonld(p_org => 't21-nao-existe')$$,
  '22023', 'organização inexistente: t21-nao-existe', 'espaços: org inexistente levanta erro');
select throws_ok($$select public.agenda_categorias_jsonld('t21-nao-existe')$$,
  '22023', 'organização inexistente: t21-nao-existe', 'categorias: org inexistente levanta erro');

-- (d) Recorte vazio devolve @graph vazio nos três feeds (3 testes).
select is(public.agenda_eventos_jsonld(p_org => 't21-org-vazia') -> '@graph', '[]'::jsonb,
  'eventos: recorte vazio não devolve a agenda inteira');
select is(public.agenda_espacos_jsonld(p_org => 't21-org-vazia') -> '@graph', '[]'::jsonb,
  'espaços: recorte vazio é vazio');
select is(public.agenda_categorias_jsonld('t21-org-vazia') -> '@graph', '[]'::jsonb,
  'categorias: recorte vazio é vazio, nem o DefinedTermSet');

-- Espaços do recorte: os que têm ocorrência do recorte (4 testes).
select is(pg_temp.ids(public.agenda_espacos_jsonld(p_org => 't21-org-a')), array[pg_temp.es('sa'), pg_temp.es('sb')],
  'espaços de A: só os com ocorrência de evento publicado de A (sd é oculto, sc é de outra fonte)');
select is(pg_temp.ids(public.agenda_espacos_jsonld(p_org => 't21-org-sobral')), array[pg_temp.es('sa')],
  'espaços de Sobral: sc está em Sobral, mas sem evento do recorte');
select is(
  (select array_agg(distinct l order by l) from jsonb_path_query(
    public.agenda_eventos_jsonld(p_org => 't21-org-a'), '$."@graph"[*].subEvent[*].location."@id"') j(v),
    lateral (select v #>> '{}' as l) x),
  pg_temp.ids(public.agenda_espacos_jsonld(p_org => 't21-org-a')),
  'todo location do feed de eventos do recorte está no feed de espaços do recorte, e só eles');
select is(pg_temp.ids(public.agenda_espacos_jsonld(0, 1, 't21-org-a')), array[pg_temp.es('sa')],
  'o feed de espaços pagina no recorte');

-- Categorias do recorte: as de eventos publicados do recorte (2 testes).
select is(pg_temp.ids(public.agenda_categorias_jsonld('t21-org-a')),
  array['categorias', 'categoria/' || (select id from public.categorias where nome = 'Música')],
  'categorias de A: Música (Dança só está no evento oculto)');
select is(pg_temp.ids(public.agenda_categorias_jsonld('t21-org-proc')),
  array['categorias'] || (select array_agg('categoria/' || id order by id) from public.categorias
    where nome in ('Música', 'Teatro')),
  'categorias da procedência: Música e Teatro');

reset role;

-- authenticated lê o recorte (1 teste).
set local role authenticated;
select is(pg_temp.ids(public.agenda_eventos_jsonld(p_org => 't21-org-b')), array[pg_temp.ev('eb1')],
  'authenticated lê o mesmo recorte');
reset role;

select * from finish();
rollback;
