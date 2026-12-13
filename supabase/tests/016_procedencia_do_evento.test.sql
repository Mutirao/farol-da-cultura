-- ADR-0010 D3 — procedência do evento: restrições das duas colunas, gravação por
-- importar_agenda (inclusive o rótulo na comparação do upsert) e leitura pública.

begin;
select plan(22);

select has_column('public', 'eventos', 'procedencia', 'eventos.procedencia existe');
select has_column('public', 'eventos', 'procedencia_nome', 'eventos.procedencia_nome existe');

-- ============ Restrição: o par é completo ou nulo ============
select throws_ok(
  $$insert into public.eventos (fonte, id_externo, nome, procedencia, procedencia_nome)
    values ('t16', 'a', 'x', 'Secult Fortaleza', 'Secult Fortaleza')$$,
  '23514', null, 'slug fora do formato é recusado');
select throws_ok(
  $$insert into public.eventos (fonte, id_externo, nome, procedencia)
    values ('t16', 'b', 'x', 'secultfor')$$,
  '23514', null, 'slug sem nome é recusado');
select throws_ok(
  $$insert into public.eventos (fonte, id_externo, nome, procedencia_nome)
    values ('t16', 'c', 'x', 'Secult Fortaleza')$$,
  '23514', null, 'nome sem slug é recusado');
select throws_ok(
  $$insert into public.eventos (fonte, id_externo, nome, procedencia, procedencia_nome)
    values ('t16', 'd', 'x', 'secultfor', '   ')$$,
  '23514', null, 'nome em branco é recusado');
select throws_ok(
  $$insert into public.eventos (fonte, id_externo, nome, procedencia, procedencia_nome)
    values ('t16', 'e', 'x', 'secultfor', repeat('x', 81))$$,
  '23514', null, 'nome com mais de 80 caracteres é recusado');
select lives_ok(
  $$insert into public.eventos (fonte, id_externo, nome, procedencia, procedencia_nome)
    values ('t16', 'f', 'x', 'secultfor', 'Secult Fortaleza')$$,
  'o par completo é aceito');
select lives_ok(
  $$insert into public.eventos (fonte, id_externo, nome) values ('t16', 'g', 'x')$$,
  'sem procedência (agente individual) é aceito');

-- ============ Lotes ============
select set_config('pgtap.lote_com', $json${
  "janela": {"de": "2030-09-01T03:00:00Z", "ate": "2030-10-01T03:00:00Z"},
  "eventos": [
    {"id_externo": "t16-ev1", "nome": "Evento com procedência",
     "procedencia": "secultfor", "procedencia_nome": "Secult Fortaleza",
     "datas": [{"id_externo": "d1", "inicio": "2030-09-10T22:00:00Z"}]},
    {"id_externo": "t16-ev2", "nome": "Evento de agente individual",
     "datas": [{"id_externo": "d1", "inicio": "2030-09-11T22:00:00Z"}]}
  ]
}$json$, true);

select set_config('pgtap.lote_rotulo_novo', $json${
  "janela": {"de": "2030-09-01T03:00:00Z", "ate": "2030-10-01T03:00:00Z"},
  "eventos": [
    {"id_externo": "t16-ev1", "nome": "Evento com procedência",
     "procedencia": "secultfor", "procedencia_nome": "Secult de Fortaleza",
     "datas": [{"id_externo": "d1", "inicio": "2030-09-10T22:00:00Z"}]},
    {"id_externo": "t16-ev2", "nome": "Evento de agente individual",
     "datas": [{"id_externo": "d1", "inicio": "2030-09-11T22:00:00Z"}]}
  ]
}$json$, true);

select set_config('pgtap.lote_sem', $json${
  "janela": {"de": "2030-09-01T03:00:00Z", "ate": "2030-10-01T03:00:00Z"},
  "eventos": [
    {"id_externo": "t16-ev1", "nome": "Evento com procedência",
     "datas": [{"id_externo": "d1", "inicio": "2030-09-10T22:00:00Z"}]},
    {"id_externo": "t16-ev2", "nome": "Evento de agente individual",
     "datas": [{"id_externo": "d1", "inicio": "2030-09-11T22:00:00Z"}]}
  ]
}$json$, true);

select set_config('pgtap.lote_metade', $json${
  "janela": {"de": "2030-09-01T03:00:00Z", "ate": "2030-10-01T03:00:00Z"},
  "eventos": [
    {"id_externo": "t16-ev1", "nome": "Evento com procedência", "procedencia": "secultfor",
     "datas": [{"id_externo": "d1", "inicio": "2030-09-10T22:00:00Z"}]}
  ]
}$json$, true);

-- ============ importar_agenda grava, compara e limpa a procedência ============
set local role service_role;

select lives_ok(
  $$select public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_com')::jsonb)$$,
  'importa o lote com procedência');
select is(
  (select procedencia from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't16-ev1'),
  'secultfor', 'grava o slug da procedência');
select is(
  (select procedencia_nome from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't16-ev1'),
  'Secult Fortaleza', 'grava o rótulo da procedência');
select is(
  (select procedencia from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't16-ev2'),
  null, 'evento sem procedência no lote fica nulo');

select is(
  public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_com')::jsonb) #>> '{eventos,alterados}',
  '0', 'o mesmo lote não altera nada');

select is(
  public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_rotulo_novo')::jsonb) #>> '{eventos,alterados}',
  '1', 'mudar só o rótulo conta como alteração do evento');
select is(
  (select procedencia_nome from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't16-ev1'),
  'Secult de Fortaleza', 'o rótulo novo foi gravado');

select is(
  public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_sem')::jsonb) #>> '{eventos,alterados}',
  '1', 'lote sem procedência limpa a do evento (a regra deixou de valer)');
select is(
  (select procedencia from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't16-ev1'),
  null, 'procedência limpa');

select throws_ok(
  $$select public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_metade')::jsonb)$$,
  '23514', null, 'lote com procedência pela metade é recusado inteiro');

reset role;

-- ============ Leitura pública ============
set local role service_role;
select public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_com')::jsonb);
reset role;

set local role anon;
select is(
  (select procedencia_nome from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't16-ev1'),
  'Secult Fortaleza', 'anon lê a procedência de evento publicado');
-- O evento ('t16', 'f') foi criado acima sem publicar.
select is(
  (select count(*) from public.eventos where fonte = 't16' and id_externo = 'f'),
  0::bigint, 'anon não lê a procedência de evento não publicado');
select throws_ok(
  $$update public.eventos set procedencia = null, procedencia_nome = null where fonte = 'mapa-cultural-ce'$$,
  '42501', null, 'anon não escreve a procedência');
reset role;

select * from finish();
rollback;
