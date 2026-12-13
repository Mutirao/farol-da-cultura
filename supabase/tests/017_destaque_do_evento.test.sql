-- Plano 12/12 §2 — destaque do evento: coluna, gravação por importar_agenda (inclusive na
-- comparação do upsert) e leitura pública.

begin;
select plan(11);

select has_column('public', 'eventos', 'destaque', 'eventos.destaque existe');

-- Registro sem lote: o default é false.
insert into public.eventos (fonte, id_externo, nome) values ('t17', 'fora', 'x');
select is(
  (select destaque from public.eventos where fonte = 't17' and id_externo = 'fora'),
  false, 'sem importação, destaque começa false');

select set_config('pgtap.lote_sem_marca', $json${
  "janela": {"de": "2030-11-01T03:00:00Z", "ate": "2030-12-01T03:00:00Z"},
  "eventos": [
    {"id_externo": "t17-a", "nome": "Sem selo",
     "datas": [{"id_externo": "d1", "inicio": "2030-11-10T22:00:00Z"}]},
    {"id_externo": "t17-b", "nome": "Marcado", "destaque": true,
     "datas": [{"id_externo": "d1", "inicio": "2030-11-11T22:00:00Z"}]},
    {"id_externo": "t17-c", "nome": "Desmarcado", "destaque": false,
     "datas": [{"id_externo": "d1", "inicio": "2030-11-12T22:00:00Z"}]}
  ]
}$json$, true);

select set_config('pgtap.lote_destaque_novo', $json${
  "janela": {"de": "2030-11-01T03:00:00Z", "ate": "2030-12-01T03:00:00Z"},
  "eventos": [
    {"id_externo": "t17-a", "nome": "Sem selo", "destaque": true,
     "datas": [{"id_externo": "d1", "inicio": "2030-11-10T22:00:00Z"}]},
    {"id_externo": "t17-b", "nome": "Marcado",
     "datas": [{"id_externo": "d1", "inicio": "2030-11-11T22:00:00Z"}]}
  ]
}$json$, true);

set local role service_role;

select lives_ok(
  $$select public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_sem_marca')::jsonb)$$,
  'importa o lote com e sem marca');
select is(
  (select destaque from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't17-a'),
  false, 'lote sem o campo grava false');
select is(
  (select destaque from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't17-b'),
  true, 'lote com o campo grava true');

select is(
  public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_sem_marca')::jsonb) #>> '{eventos,alterados}',
  '0', 'o mesmo lote não altera nada');

select is(
  public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_destaque_novo')::jsonb) #>> '{eventos,alterados}',
  '2', 'ganhar e perder o destaque contam como alteração');
select is(
  (select destaque from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't17-a'),
  true, 'destaque novo gravado');
select is(
  (select destaque from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't17-b'),
  false, 'destaque retirado quando o lote deixa de marcar');

reset role;

-- Leitura pública: destaque do publicado aparece; do não publicado, não.
set local role service_role;
select public.importar_agenda('mapa-cultural-ce', current_setting('pgtap.lote_destaque_novo')::jsonb);
reset role;

set local role anon;
select is(
  (select destaque from public.eventos where fonte = 'mapa-cultural-ce' and id_externo = 't17-a'),
  true, 'anon lê o destaque de evento publicado');
select throws_ok(
  $$update public.eventos set destaque = true where fonte = 'mapa-cultural-ce'$$,
  '42501', null, 'anon não escreve o destaque');
reset role;

select * from finish();
rollback;
