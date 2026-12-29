-- T5 (ADR-0015, docs/contrato-schema-org-v1.md §9) — organização `rede` (20261229000100):
-- a linha existe com o recorte decidido (subsite da Rede no mapas.tec.br, gravado como
-- procedência) e `p_org=rede` só devolve evento dessa fonte com essa procedência.
-- Os dados usam id_externo 't24-*'; nada sobrevive ao rollback.

begin;
select plan(7);

-- Linha cadastrada pela migração (1 teste).
select results_eq(
  $$select nome, instancias, municipios, procedencias from public.organizacoes where id = 'rede'$$,
  $$values ('Rede pela Soberania Digital', '{mapas-tec-br}'::text[], '{}'::text[],
    '{rede-soberania-digital}'::text[])$$,
  'a organização rede existe com o recorte do subsite da Rede no mapas.tec.br');

insert into public.espacos (fonte, id_externo, nome, municipio, publicado)
values ('mapas-tec-br', 't24-espaco', 'Espaço T24', 'T24 Remoto', true);

insert into public.eventos (fonte, id_externo, nome, publicado, procedencia, procedencia_nome)
values
  ('mapas-tec-br', 't24-rede', 'Da Rede', true, 'rede-soberania-digital', 'Rede pela Soberania Digital'),
  ('mapas-tec-br', 't24-padrao', 'Do resto da instância', true, 'mapas-tec-br', 'Mapas Tec BR'),
  ('mapas-tec-br', 't24-sem-rotulo', 'Sem procedência', true, null, null),
  ('mapa-cultural-ce', 't24-outra-fonte', 'De outra fonte', true, 'rede-soberania-digital', 'Rede pela Soberania Digital');

insert into public.eventos_datas (evento_id, espaco_id, id_externo, inicio)
select e.id, s.id, 't24-d1', '2030-08-01T22:00:00Z'::timestamptz
from public.eventos e
join public.espacos s on s.fonte = e.fonte and s.id_externo = 't24-espaco'
where e.id_externo = 't24-rede';

-- O evento 't24-*' está em p_org=rede?
create function pg_temp.na_rede(p_id_externo text) returns boolean language sql stable as $f$
  select exists (
    select 1
    from jsonb_array_elements(public.agenda_eventos_jsonld(0, 500, 'rede') -> '@graph') g
    join public.eventos e on g ->> '@id' = 'evento/' || e.id
    where e.id_externo = p_id_externo)
$f$;

set local role anon;

-- Contrato com p_org=rede (6 testes).
select ok(pg_temp.na_rede('t24-rede'),
  'evento do mapas.tec.br com a procedência da Rede entra, em qualquer município');
select ok(not pg_temp.na_rede('t24-padrao'),
  'evento do mapas.tec.br com outra procedência não entra');
select ok(not pg_temp.na_rede('t24-sem-rotulo'),
  'evento do mapas.tec.br sem procedência não entra');
select ok(not pg_temp.na_rede('t24-outra-fonte'),
  'evento de outra fonte não entra, nem com a procedência da Rede');
select is((select count(*) from public.eventos where id_externo like 't24-%'), 4::bigint,
  'os quatro eventos são públicos: quem os tira é o recorte, não a RLS');
select is(public.agenda_eventos_jsonld(0, 500, 'rede') ->> 'farol:org', 'rede',
  'a resposta declara farol:org');

select * from finish();
rollback;
