-- Carimbo da última sincronização da agenda: gatilho em `versao`, leitura pública
-- só de um timestamp e fonte inelegível devolvendo null.

begin;
select plan(13);

select has_function('public', 'agenda_atualizada_em', array['text'], 'função pública existe');
select has_column('private', 'versao_importacao_agenda', 'atualizada_em', 'coluna do carimbo existe');
select has_trigger('private', 'versao_importacao_agenda', 'carimbar_atualizada_em', 'gatilho existe');

-- Sem sincronização ainda: null (carimbo só nasce com a primeira importação).
set local role anon;
select is(public.agenda_atualizada_em(), null::timestamptz,
  'anon lê: sem sincronização ainda devolve null');
reset role;

-- Uma importação bem-sucedida incrementa a versão: o gatilho carimba agora.
update private.versao_importacao_agenda set versao = versao + 1
where fonte = 'mapa-cultural-ce';
set local role anon;
select ok(
  public.agenda_atualizada_em() between now() - interval '5 seconds' and now() + interval '5 seconds',
  'anon lê o instante da última sincronização');
select ok(
  public.agenda_atualizada_em('mapa-cultural-ce') = public.agenda_atualizada_em(),
  'sem fonte, com só o Ceará ativo, devolve o instante dele');
reset role;

-- Atualizar outra coluna, sem mudar a versão, não mexe no carimbo.
create temp table carimbo_antes as
  select atualizada_em from private.versao_importacao_agenda where fonte = 'mapa-cultural-ce';
update private.versao_importacao_agenda set versao = versao where fonte = 'mapa-cultural-ce';
select is(
  (select atualizada_em from private.versao_importacao_agenda where fonte = 'mapa-cultural-ce'),
  (select atualizada_em from carimbo_antes),
  'update sem mudar a versão preserva o carimbo');

-- Fonte desconhecida, inativa ou de cobertura parcial: null, sem erro.
insert into public.instancias_oficiais (
  slug, nome, base, site_url, api_url, fuso, cobertura_integral, ativa
) values
  ('fonte-inativa', 'Inativa', 'fonte-inativa', 'https://a.test', 'https://a.test', 'America/Fortaleza', true, false),
  ('subsite-parcial', 'Subsite', 'base-mae', 'https://b.test', 'https://b.test', 'America/Fortaleza', false, true);
insert into private.versao_importacao_agenda (fonte) values ('fonte-inativa'), ('subsite-parcial');
update private.versao_importacao_agenda set versao = versao + 1
where fonte in ('fonte-inativa', 'subsite-parcial');
set local role anon;
select is(public.agenda_atualizada_em('fonte-inativa'), null::timestamptz, 'fonte inativa devolve null');
select is(public.agenda_atualizada_em('subsite-parcial'), null::timestamptz, 'cobertura parcial devolve null');
select is(public.agenda_atualizada_em('nao-existe'), null::timestamptz, 'fonte inexistente devolve null');
reset role;

-- Sem fonte: a sincronização mais antiga entre as ativas (ADR-0010). Com fonte: só a dela.
insert into public.instancias_oficiais (
  slug, nome, base, site_url, api_url, fuso, cobertura_integral, ativa
) values
  ('fonte-antiga', 'Antiga', 'fonte-antiga', 'https://c.test', 'https://c.test', 'America/Fortaleza', true, true);
insert into private.versao_importacao_agenda (fonte, atualizada_em)
values ('fonte-antiga', now() - interval '3 days');
set local role anon;
select ok(
  public.agenda_atualizada_em() < now() - interval '2 days',
  'sem fonte: o instante da sincronização mais antiga entre as ativas');
select ok(
  public.agenda_atualizada_em('mapa-cultural-ce') > now() - interval '1 minute',
  'com fonte: só o instante dela, sem arrastar o das outras');
reset role;

-- A tabela de versões continua fechada para anon: só a função expõe o carimbo.
set local role anon;
select throws_ok(
  $$select atualizada_em from private.versao_importacao_agenda$$,
  '42501', null, 'anon não lê a tabela privada diretamente');
reset role;

select * from finish();
rollback;
