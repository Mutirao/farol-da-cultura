-- T6 (ADR-0015, docs/contrato-schema-org-v1.md §9) — organização `farol` (20261228000100):
-- a linha existe, cobre exatamente as instâncias oficiais do catálogo, não recorta por município
-- nem procedência, e `p_org=farol` devolve os mesmos eventos que a agenda inteira para toda fonte
-- oficial, em qualquer município e com qualquer procedência.
-- Os dados usam id_externo 't23-*' e município 'T23 Remoto'; nada sobrevive ao rollback.

begin;
select plan(9);

-- Linha cadastrada pela migração (4 testes).
select is((select nome from public.organizacoes where id = 'farol'), 'Farol da Cultura',
  'a organização farol existe');
select set_eq(
  $$select unnest(instancias) from public.organizacoes where id = 'farol'$$,
  $$select slug from public.instancias_oficiais$$,
  'farol cobre exatamente as instâncias oficiais (instância nova entra nas duas listas)');
select is((select cardinality(municipios) from public.organizacoes where id = 'farol'), 0,
  'farol não recorta por município');
select is((select cardinality(procedencias) from public.organizacoes where id = 'farol'), 0,
  'farol não recorta por procedência');

-- Um evento de cada instância oficial, num município que nenhuma organização cita, com
-- procedência qualquer, e um sem ocorrência.
insert into public.espacos (fonte, id_externo, nome, municipio, publicado)
select i.slug, 't23-espaco', 'Espaço T23 ' || i.slug, 'T23 Remoto', true
from public.instancias_oficiais i;

insert into public.eventos (fonte, id_externo, nome, publicado, procedencia, procedencia_nome)
select i.slug, 't23-evento', 'Evento T23 ' || i.slug, true, 't23-qualquer', 'Procedência T23'
from public.instancias_oficiais i
union all
select i.slug, 't23-sem-data', 'Evento T23 sem data ' || i.slug, true, null, null
from public.instancias_oficiais i;

insert into public.eventos_datas (evento_id, espaco_id, id_externo, inicio)
select e.id, s.id, 't23-d1', '2030-08-01T22:00:00Z'::timestamptz
from public.eventos e
join public.espacos s on s.fonte = e.fonte and s.id_externo = 't23-espaco'
where e.id_externo = 't23-evento';

create function pg_temp.ids(p_saida jsonb) returns text[] language sql immutable as $f$
  select coalesce(array_agg(g ->> '@id' order by o), '{}')
  from jsonb_array_elements(p_saida -> '@graph') with ordinality x(g, o)
$f$;

-- Eventos da agenda inteira que vêm de instância oficial, na mesma ordem do feed.
create function pg_temp.oficiais(p_saida jsonb) returns text[] language sql stable as $f$
  select coalesce(array_agg(g ->> '@id' order by o), '{}')
  from jsonb_array_elements(p_saida -> '@graph') with ordinality x(g, o)
  where g ->> 'farol:fonte' in (select slug from public.instancias_oficiais)
$f$;

set local role anon;

-- Contrato com p_org=farol (5 testes).
select is(pg_temp.ids(public.agenda_eventos_jsonld(0, 500, 'farol')),
  pg_temp.oficiais(public.agenda_eventos_jsonld(0, 500)),
  'p_org=farol devolve os mesmos eventos da agenda inteira, de toda fonte oficial');
select ok(
  (select count(*) from unnest(pg_temp.ids(public.agenda_eventos_jsonld(0, 500, 'farol'))) x(id)
   where id in (select 'evento/' || id from public.eventos where id_externo like 't23-%'))
  = (select count(*) from public.eventos where id_externo like 't23-%'),
  'evento oficial em município e procedência fora de qualquer recorte entra, com ou sem data');
select is(public.agenda_eventos_jsonld(0, 500, 'farol') #> '{@graph}',
  (select coalesce(jsonb_agg(g order by o), '[]'::jsonb)
   from jsonb_array_elements(public.agenda_eventos_jsonld(0, 500) -> '@graph') with ordinality x(g, o)
   where g ->> 'farol:fonte' in (select slug from public.instancias_oficiais)),
  'cada evento sai igual, com todas as ocorrências (subEvent), nos dois feeds');
select ok(
  (select bool_and(id = any(pg_temp.ids(public.agenda_espacos_jsonld(0, 500, 'farol'))))
   from (select 'espaco/' || id as id from public.espacos where id_externo = 't23-espaco') s),
  'espaço com evento oficial entra no recorte farol');
select is(public.agenda_eventos_jsonld(0, 500, 'farol') ->> 'farol:org', 'farol',
  'a resposta declara farol:org');

select * from finish();
rollback;
