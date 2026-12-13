-- Ativação (ADR-0010 D4): as duas fontes aprovadas ficam ativas e o guard passa
-- a aceitá-las; o resto do catálogo não muda.

begin;
select plan(5);

select is(
  (select bool_and(ativa and cobertura_integral)
   from public.instancias_oficiais
   where slug in ('rede-das-artes', 'mapas-tec-br')),
  true, 'rede-das-artes e mapas-tec-br ativas e integrais');
select is(
  (select count(*) from public.instancias_oficiais where ativa),
  3::bigint, 'três fontes ativas (Ceará + as duas novas)');
select is(public.versao_agenda('rede-das-artes'), 0::bigint,
  'versao_agenda aceita a rede-das-artes ativa');
select is(public.versao_agenda('mapas-tec-br'), 0::bigint,
  'versao_agenda aceita o mapas-tec-br ativo');
set local role anon;
select is(
  (select count(*) from public.instancias_oficiais where ativa),
  3::bigint, 'anon vê as três fontes ativas (o app lê o catálogo)');
reset role;

select * from finish();
rollback;
