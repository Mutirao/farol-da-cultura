-- ADR-0013 / docs/contrato-schema-org-v1.md — RPCs de leitura em JSON-LD: privilégios, RLS (as
-- funções são `security invoker`), normalizadores, paginação por keyset e o teste de contrato:
-- toda propriedade emitida tem de estar no subconjunto pinado do vocabulário schema.org ou ter
-- prefixo `farol:`. O pin é conferido contra o vocabulário oficial por
-- `node scripts/contrato/verificar-vocabulario.ts` (ver o cabeçalho do script).
-- Os dados usam fontes 't20-*' e partem do maior id existente, para não depender do seed.sql.

begin;
select plan(66);

-- pin:begin
select set_config('pgtap.pin_vocabulario', $json${
  "propriedades": {
    "Event": [
      "name", "description", "disambiguatingDescription", "image", "identifier", "about",
      "audience", "subEvent", "startDate", "endDate", "location", "isAccessibleForFree", "offers"
    ],
    "Place": ["name", "description", "address", "geo", "amenityFeature", "identifier"],
    "PostalAddress": ["streetAddress", "addressLocality", "addressCountry"],
    "GeoCoordinates": ["latitude", "longitude"],
    "LocationFeatureSpecification": ["name", "value"],
    "PropertyValue": ["propertyID", "value"],
    "Offer": ["price", "priceCurrency", "description"],
    "PeopleAudience": ["suggestedMinAge"],
    "DefinedTermSet": ["name"],
    "DefinedTerm": ["name", "inDefinedTermSet"]
  },
  "subtipos": {
    "Event": [
      "MusicEvent", "TheaterEvent", "DanceEvent", "ScreeningEvent", "ExhibitionEvent",
      "EducationEvent", "SportsEvent", "LiteraryEvent"
    ]
  },
  "farol": ["fonte", "procedencia", "procedenciaNome", "destaque"]
}$json$, true);
-- pin:end

-- Quantas violações o pin acusa numa saída: tipo fora do pin, propriedade do vocabulário fora do
-- pin para o tipo do nó, ou `farol:` fora da lista. Percorre @graph e os objetos tipados aninhados.
create function pg_temp.violacoes(p_saida jsonb) returns bigint language sql stable as $f$
  with recursive
  cfg(j) as (select current_setting('pgtap.pin_vocabulario')::jsonb),
  pin(tipo, prop) as (
    select t.key, p.v
    from cfg, jsonb_each(cfg.j -> 'propriedades') t, jsonb_array_elements_text(t.value) p(v)
    union all
    select s.v, p.v
    from cfg, jsonb_each(cfg.j -> 'subtipos') st,
      jsonb_array_elements_text(st.value) s(v),
      jsonb_array_elements_text(cfg.j -> 'propriedades' -> st.key) p(v)
  ),
  nos(no) as (
    select g.value from jsonb_array_elements(p_saida -> '@graph') g
    union all
    select v.value
    from nos, jsonb_each(nos.no) kv,
      jsonb_array_elements(
        case jsonb_typeof(kv.value) when 'array' then kv.value else jsonb_build_array(kv.value) end
      ) v
    where jsonb_typeof(v.value) = 'object' and v.value ? '@type'
  )
  select
    (select count(*) from nos n where not exists (select 1 from pin where pin.tipo = n.no ->> '@type'))
    + (select count(*)
       from nos n cross join lateral jsonb_object_keys(n.no) k
       where k not like '@%' and k not like 'farol:%'
         and not exists (select 1 from pin where pin.tipo = n.no ->> '@type' and pin.prop = k))
    + (select count(*)
       from nos n cross join lateral jsonb_object_keys(n.no) k, cfg
       where k like 'farol:%'
         and substr(k, 7) not in (select jsonb_array_elements_text(cfg.j -> 'farol')))
$f$;

-- Estrutura e privilégios (7 testes). Assinaturas com `p_org` desde a v1.1 (20261224000100).
select has_schema('jsonld', 'schema dos auxiliares existe');
select has_function('public', 'agenda_eventos_jsonld', array['bigint', 'integer', 'text'], 'RPC de eventos existe');
select has_function('public', 'agenda_espacos_jsonld', array['bigint', 'integer', 'text'], 'RPC de espaços existe');
select has_function('public', 'agenda_categorias_jsonld', array['text'], 'RPC de categorias existe');
select function_privs_are('public', 'agenda_eventos_jsonld', array['bigint', 'integer', 'text'], 'anon', array['EXECUTE'],
  'anon executa a RPC de eventos');
create role t20_sem_grants nologin;
select ok(
  not has_function_privilege('t20_sem_grants', 'public.agenda_eventos_jsonld(bigint, integer, text)', 'execute'),
  'a execução não ficou aberta a qualquer papel por herança de PUBLIC');
select is(
  (select count(*) filter (where not p.prosecdef) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'agenda\_%\_jsonld'),
  3::bigint, 'as três RPCs são security invoker: a RLS decide o que é público');

-- Normalizadores (14 testes).
select results_eq(
  $$select jsonld.preco(t) from unnest(array[
      'R$ 10,00', 'R$10', 'R$ 1.234,50', 'r$ 5,5', 'R$ 40,00 (material incluído)',
      'R$ 10 a R$ 20', '10', 'Gratuito', '', null]) with ordinality u(t, o) order by o$$,
  $$values (10.00::numeric), (10::numeric), (1234.50::numeric), (5.5::numeric), (null::numeric),
      (null), (null), (null), (null), (null)$$,
  'preço só vira número quando o texto inteiro é um valor em reais');
select results_eq(
  $$select jsonld.idade_minima(t) from unnest(array[
      'Livre', 'livre para todos os públicos', 'L', '10 anos', '+12', '14+', '16 ANOS',
      'a partir de 18 anos', '15 anos', 'Livre (menores de 10 acompanhados)', '', null])
    with ordinality u(t, o) order by o$$,
  $$values (0::smallint), (0::smallint), (0::smallint), (10::smallint), (12::smallint),
      (14::smallint), (16::smallint), (18::smallint), (null::smallint), (null), (null), (null)$$,
  'classificação só vira idade na escala 0/10/12/14/16/18 e sem texto extra');
select results_eq(
  $$select jsonld.tipo_evento(t) from unnest(array[
      'Música', 'Teatro', 'Dança', 'Cinema', 'Audiovisual', 'Exposição', 'Artes Visuais',
      'Formação', 'Curso ou Oficina', 'Ação Educativa', 'Esporte', 'Literatura',
      'Cultura Tradicional', '', null]) with ordinality u(t, o) order by o$$,
  $$values ('MusicEvent'), ('TheaterEvent'), ('DanceEvent'), ('ScreeningEvent'), ('ScreeningEvent'),
      ('ExhibitionEvent'), ('ExhibitionEvent'), ('EducationEvent'), ('EducationEvent'),
      ('EducationEvent'), ('SportsEvent'), ('LiteraryEvent'), (null), (null), (null)$$,
  'categoria vira subtipo de Event; sem equivalente é null');
select is(jsonld.instante('2030-06-10T22:00:00Z', 'America/Fortaleza'), '2030-06-10T19:00:00-03:00',
  'instante usa o deslocamento do fuso da instância');
select is(jsonld.instante('2030-06-10T22:00:00Z', 'Asia/Kolkata'), '2030-06-11T03:30:00+05:30',
  'deslocamento com meia hora');
select is(jsonld.instante('2030-06-10T22:00:00Z', null), '2030-06-10T22:00:00Z',
  'sem fuso conhecido o instante sai em UTC, sem presumir fuso');
select is(jsonld.instante('2030-06-10T22:00:00Z', 'America/Nao_Existe'), '2030-06-10T22:00:00Z',
  'fuso inválido cai em UTC em vez de derrubar o feed');
select is(jsonld.instante(null, 'America/Fortaleza'), null, 'instante nulo continua nulo');
select is(jsonld.contexto() ->> '@base', 'https://farol.app.br/', 'o contexto fixa @base');
select is(jsonld.contexto() ->> '@vocab', 'https://schema.org/', 'o contexto fixa o vocabulário');
select is(jsonld.contexto() #>> '{subEvent,@container}', '@set', 'listas multivaloradas são sempre arrays');
select is(jsonld.contexto() #>> '{about,@container}', '@set', 'about é sempre array');
select is(jsonld.contexto() #>> '{amenityFeature,@container}', '@set', 'amenityFeature é sempre array');
select ok(jsonld.contexto() ? 'farol', 'o contexto declara o prefixo farol');

-- Dados de teste, gravados como dono das tabelas.
select set_config('pgtap.base_ev', (select coalesce(max(id), 0) from public.eventos)::text, true);
select set_config('pgtap.base_es', (select coalesce(max(id), 0) from public.espacos)::text, true);

insert into public.instancias_oficiais (slug, nome, base, site_url, fuso, api_url, ativa)
values ('t20-instancia', 'Instância de teste', 't20-base', 'https://t20.example',
  'America/Fortaleza', 'https://t20.example/api', true);

insert into public.categorias (nome) values ('Música'), ('Teatro') on conflict (nome) do nothing;

insert into public.espacos (fonte, id_externo, nome, descricao, endereco, municipio, latitude, longitude,
  acessibilidade_fisica, publicado)
values
  ('t20-instancia', 's1', 'Espaço completo', 'Sala de teste', 'Rua A, 10', 'Fortaleza', -3.73, -38.52,
    array['Rampa', '  ', 'Elevador'], true),
  ('t20-instancia', 's2', 'Espaço mínimo', null, null, null, null, null, '{}', true),
  ('t20-instancia', 's3', 'Espaço oculto', null, null, null, null, null, '{}', false);

insert into public.eventos (fonte, id_externo, nome, descricao_curta, descricao_longa, classificacao_etaria,
  imagem_url, publicado, destaque, procedencia, procedencia_nome)
values
  ('t20-instancia', 'e1', 'Show de música', 'Resumo do show', 'Descrição longa do show', '16 anos',
    'https://t20.example/e1.jpg', true, true, 'proc-t20', 'Procedência T20'),
  ('t20-sem-instancia', 'e2', 'Sem instância', null, null, 'Livre (menores de 10 acompanhados)',
    null, true, false, null, null),
  ('t20-instancia', 'e3', 'Evento oculto', null, null, null, null, false, false, null, null),
  ('t20-instancia', 'e4', 'Música e teatro', 'Só o resumo', null, null, null, true, false, null, null);

insert into public.eventos_categorias (evento_id, categoria_id)
select e.id, c.id from public.eventos e
join public.categorias c on (e.id_externo = 'e1' and c.nome = 'Música')
  or (e.id_externo = 'e4' and c.nome in ('Música', 'Teatro'))
where e.fonte = 't20-instancia';

insert into public.eventos_datas (evento_id, espaco_id, id_externo, inicio, fim, preco, gratuito)
select e.id, s.id, v.ext, v.inicio::timestamptz, v.fim::timestamptz, v.preco, v.gratuito
from (values
  ('e1', 's1', 'd1', '2030-06-10T22:00:00Z', '2030-06-11T00:30:00Z', 'R$ 10,00', false),
  ('e1', 's3', 'd2', '2030-06-11T22:00:00Z', null, 'R$ 40,00 (material incluído)', null),
  ('e2', 's2', 'd1', '2030-06-12T22:00:00Z', null, 'Gratuito', true),
  ('e4', null, 'd1', '2030-06-13T22:00:00Z', null, null, null)
) as v(evento, espaco, ext, inicio, fim, preco, gratuito)
join public.eventos e on e.id_externo = v.evento and e.fonte like 't20-%'
left join public.espacos s on s.id_externo = v.espaco and s.fonte = 't20-instancia';

-- Feed de eventos como visitante sem sessão (anon) (25 testes).
set local role anon;

select is(
  jsonb_array_length(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 100) -> '@graph'),
  3, 'só os três eventos publicados aparecem (RLS vale: o oculto não vaza)');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) ->> 'farol:contrato', 'v1',
  'o feed declara a versão do contrato');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) -> '@context', jsonld.contexto(),
  'o feed usa o contexto único');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) -> 'farol:proximo', null,
  'a última página não traz farol:proximo');

select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,@type}',
  'MusicEvent', 'categoria Música dá MusicEvent');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,description}',
  'Descrição longa do show', 'description é a descrição longa');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint)
    #>> '{@graph,0,disambiguatingDescription}',
  'Resumo do show', 'a descrição curta vai em disambiguatingDescription');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,identifier,propertyID}',
  't20-base', 'identifier usa a base da instância, não o slug da fonte');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,0,audience}',
  '{"@type": "PeopleAudience", "suggestedMinAge": 16}'::jsonb, 'classificação vira PeopleAudience');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,farol:procedencia}',
  'proc-t20', 'procedência vai como literal farol:');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,0,farol:destaque}',
  'true'::jsonb, 'destaque vai como literal farol:');
select is(jsonb_array_length(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,0,subEvent}'),
  2, 'cada data é uma ocorrência em subEvent');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,subEvent,0,startDate}',
  '2030-06-10T19:00:00-03:00', 'startDate com o deslocamento do fuso da instância');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,subEvent,0,endDate}',
  '2030-06-10T21:30:00-03:00', 'endDate idem');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,0,subEvent,0,location,@id}',
  'espaco/' || (select id from public.espacos where id_externo = 's1' and fonte = 't20-instancia'),
  'location referencia o espaço público');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,0,subEvent,0,offers}',
  '{"@type": "Offer", "price": 10.00, "priceCurrency": "BRL", "description": "R$ 10,00"}'::jsonb,
  'valor puro em reais vira price + BRL e mantém o texto da fonte');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,0,subEvent,0,isAccessibleForFree}',
  'false'::jsonb, 'gratuito=false conhecido vira isAccessibleForFree false');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,0,subEvent,1}',
  jsonb_build_object(
    '@id', 'evento/' || (select id from public.eventos where id_externo = 'e1' and fonte = 't20-instancia')
      || '#data-' || (select d.id from public.eventos_datas d join public.eventos e on e.id = d.evento_id
        where e.id_externo = 'e1' and e.fonte = 't20-instancia' and d.id_externo = 'd2'),
    '@type', 'Event',
    'startDate', '2030-06-11T19:00:00-03:00',
    'offers', jsonb_build_object('@type', 'Offer', 'description', 'R$ 40,00 (material incluído)')),
  'espaço oculto e gratuito desconhecido somem; preço com texto extra fica só na descrição');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,1,@type}',
  'Event', 'sem categoria mapeável o tipo é Event');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,1,identifier,propertyID}',
  't20-sem-instancia', 'fonte sem instância usa a própria fonte em propertyID');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,1,subEvent,0,startDate}',
  '2030-06-12T22:00:00Z', 'fonte sem instância: instante em UTC, sem presumir fuso');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,1,audience}', null,
  'classificação ambígua é omitida');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,2,@type}',
  'Event', 'categorias que divergem (Música e Teatro) ficam em Event');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #>> '{@graph,2,description}',
  'Só o resumo', 'sem descrição longa, a curta é a description');
select is(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint) #> '{@graph,2,disambiguatingDescription}',
  null, 'e não se repete em disambiguatingDescription');

-- Paginação por keyset (5 testes).
select is(jsonb_array_length(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 2) -> '@graph'),
  2, 'p_limite corta a página');
select is((public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 2) ->> 'farol:proximo')::bigint,
  (select max(id) from public.eventos where id_externo in ('e1', 'e2') and fonte like 't20-%'),
  'farol:proximo é o último id da página');
select is(jsonb_array_length(public.agenda_eventos_jsonld(
    (public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 2) ->> 'farol:proximo')::bigint, 2) -> '@graph'),
  1, 'p_apos continua de onde a página parou');
select is(public.agenda_eventos_jsonld(
    (public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 2) ->> 'farol:proximo')::bigint, 2) -> 'farol:proximo',
  null, 'e a última página não traz farol:proximo');
select is(jsonb_array_length(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 0) -> '@graph'),
  1, 'p_limite abaixo de 1 vale 1');

-- Feed de espaços (7 testes).
select is(jsonb_array_length(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint, 100) -> '@graph'),
  2, 'só os dois espaços publicados aparecem');
select is(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint) #> '{@graph,0,address}',
  '{"@type": "PostalAddress", "streetAddress": "Rua A, 10", "addressLocality": "Fortaleza", "addressCountry": "BR"}'::jsonb,
  'endereço vira PostalAddress');
select is(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint) #> '{@graph,0,geo}',
  '{"@type": "GeoCoordinates", "latitude": -3.73, "longitude": -38.52}'::jsonb, 'coordenada vira GeoCoordinates');
select is(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint) #> '{@graph,0,amenityFeature}',
  '[{"@type": "LocationFeatureSpecification", "name": "Rampa", "value": true},
    {"@type": "LocationFeatureSpecification", "name": "Elevador", "value": true}]'::jsonb,
  'acessibilidade vira amenityFeature, com o rótulo verbatim e sem item em branco');
select is(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint) #>> '{@graph,0,identifier,propertyID}',
  't20-base', 'identifier do espaço usa a base da instância');
select is(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint) -> '@graph' -> 1,
  jsonb_build_object(
    '@id', 'espaco/' || (select id from public.espacos where id_externo = 's2' and fonte = 't20-instancia'),
    '@type', 'Place', 'name', 'Espaço mínimo',
    'identifier', jsonb_build_object('@type', 'PropertyValue', 'propertyID', 't20-base', 'value', 's2'),
    'farol:fonte', 't20-instancia'),
  'sem endereço, coordenada ou acessibilidade esses campos somem (nunca 0,0)');
select is(jsonb_array_length(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint, 1) -> '@graph'),
  1, 'o feed de espaços também pagina');

-- Categorias (3 testes).
select is(public.agenda_categorias_jsonld() #>> '{@graph,0,@type}', 'DefinedTermSet',
  'o conjunto de categorias vem primeiro');
select ok(
  exists (
    select 1 from jsonb_array_elements(public.agenda_categorias_jsonld() -> '@graph') t
    where t ->> '@type' = 'DefinedTerm' and t ->> 'name' = 'Música' and t #>> '{inDefinedTermSet,@id}' = 'categorias'),
  'cada categoria é um DefinedTerm ligado ao conjunto');
select is(
  (select count(*) from jsonb_array_elements(public.agenda_categorias_jsonld() -> '@graph') t
    where t ->> '@type' = 'DefinedTerm'),
  (select count(*) from public.categorias), 'todas as categorias aparecem');

-- Teste de contrato (4 testes): nada fora do pin, e o verificador acusa o que sobra.
select is(pg_temp.violacoes(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 100)), 0::bigint,
  'eventos: só propriedades do vocabulário pinado ou farol: permitido');
select is(pg_temp.violacoes(public.agenda_espacos_jsonld(current_setting('pgtap.base_es')::bigint, 100)), 0::bigint,
  'espaços: só propriedades do vocabulário pinado ou farol: permitido');
select is(pg_temp.violacoes(public.agenda_categorias_jsonld()), 0::bigint,
  'categorias: só propriedades do vocabulário pinado ou farol: permitido');
select is(pg_temp.violacoes('{"@graph": [{"@type": "Event", "naoExiste": 1, "farol:solto": 2,
    "location": {"@type": "Place", "openingHours": "x"}}, {"@type": "Fantasia"}]}'::jsonb), 4::bigint,
  'o verificador acusa propriedade, farol: e tipo fora do pin');

reset role;

-- authenticated lê o mesmo feed (1 teste).
set local role authenticated;
select is(jsonb_array_length(public.agenda_eventos_jsonld(current_setting('pgtap.base_ev')::bigint, 100) -> '@graph'),
  3, 'authenticated lê o mesmo feed público');
reset role;

select * from finish();
rollback;
