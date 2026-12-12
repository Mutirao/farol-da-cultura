-- Carnaval 2027 (E1.5/E2.3/E2.5/T1) — RLS, privilégios, consentimento LGPD,
-- bloqueio de avaliação antes do início, agregação sem PII e painel do Carnaval.

begin;
select plan(29);

-- ============ Fixtures ============
create temp table t (nome text primary key, valor jsonb);
grant all on t to authenticated, anon, service_role;

insert into auth.users (id, aud, role, email, created_at, updated_at)
values ('66666666-6666-4666-8666-666666666661', 'authenticated', 'authenticated',
        'curador-carnaval@teste.local', now(), now()),
       ('66666666-6666-4666-8666-666666666662', 'authenticated', 'authenticated',
        'sem-curador-carnaval@teste.local', now(), now());

insert into public.users (id, email, is_active, role)
values (9401, 'curador-carnaval@teste.local', true, 'curator');

insert into private.curator_identities (auth_user_id, user_id)
values ('66666666-6666-4666-8666-666666666661', 9401);

-- Dois eventos na agenda: 9401 já iniciou, 9402 ainda vai acontecer, 9403 não publicado.
insert into public.eventos (id, fonte, id_externo, nome, publicado)
overriding system value
values (9401, 'mapa-cultural-ce', 'carn-1', 'Bloco Iniciado', true),
       (9402, 'mapa-cultural-ce', 'carn-2', 'Bloco Futuro', true),
       (9403, 'mapa-cultural-ce', 'carn-3', 'Bloco Oculto', false);

insert into public.eventos_datas (evento_id, id_externo, inicio)
values (9401, 'd1', now() - interval '2 hours'),
       (9402, 'd1', now() + interval '2 days'),
       (9403, 'd1', now() - interval '1 hour');

-- ============ RLS e privilégios ============
select is(
  (select count(*) from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where (n.nspname = 'public' and c.relname = 'avisos_publicos')
      or (n.nspname = 'private' and c.relname in ('avaliacoes_eventos', 'buscas_sem_resultado', 'uso_agregado'))
     and c.relrowsecurity),
  4::bigint, 'RLS habilitado nas 4 novas tabelas');

select ok(has_function_privilege('anon', 'public.registrar_avaliacao_evento(bigint,smallint,text,bool)', 'execute'),
  'anon executa registrar_avaliacao_evento');
select ok(has_function_privilege('anon', 'public.registrar_busca_vazia(text)', 'execute'),
  'anon executa registrar_busca_vazia');
select ok(has_function_privilege('anon', 'public.registrar_evento_uso(text,bigint,text)', 'execute'),
  'anon executa registrar_evento_uso');
select ok(not has_function_privilege('anon', 'public.publicar_aviso_publico(text,text,text,text,bigint,timestamptz)', 'execute'),
  'anon não publica aviso');
select ok(not has_function_privilege('anon', 'public.resumo_painel_carnaval(int)', 'execute'),
  'anon não lê painel do Carnaval');

-- ============ 1. Avisos públicos: curador publica/encerra, anon lê só ativos ============
set local role authenticated;
set local request.jwt.claims to '{"sub":"66666666-6666-4666-8666-666666666662"}';
select throws_ok(
  $$select public.publicar_aviso_publico('Título', 'Mensagem de teste')$$,
  '42501', 'publicar_aviso_publico: operador sem vínculo de curador ativo',
  'authenticated sem vínculo não publica aviso');

set local request.jwt.claims to '{"sub":"66666666-6666-4666-8666-666666666661"}';
insert into t
select 'av1', public.publicar_aviso_publico(
  'Reforço de ônibus no Benfica', 'Linhas extras até 02h.', 'transporte', 'Benfica', 9401, now() + interval '1 day'
);
insert into t
select 'av2', public.publicar_aviso_publico(
  'Aviso encerrado', 'Não deve aparecer para anon.', 'geral', 'Mocinha', null, null
);
select is(
  (public.encerrar_aviso_publico((select (valor ->> 'id')::bigint from t where nome = 'av2')) ->> 'ativo')::bool,
  false, 'curador encerra aviso público');
reset role;

set local role anon;
select is(
  (select count(*) from public.avisos_publicos where id in (
    (select (valor ->> 'id')::bigint from t where nome = 'av1'),
    (select (valor ->> 'id')::bigint from t where nome = 'av2')
  )),
  1::bigint, 'anon lê apenas o aviso ativo');
select throws_ok(
  $$insert into public.avisos_publicos (titulo, mensagem, publicado_por) values ('x', 'y', 9401)$$,
  '42501', null, 'anon não insere aviso diretamente');
select throws_ok(
  $$select * from private.avaliacoes_eventos$$,
  '42501', null, 'anon não acessa tabela privada de avaliações');

-- ============ 2. Avaliação pós-início com consentimento LGPD ============
select throws_ok(
  $$select public.registrar_avaliacao_evento(9401, 5::smallint, 'programacao', false)$$,
  '22023', 'registrar_avaliacao_evento: consentimento é obrigatório',
  'avaliação sem consentimento é recusada');
select throws_ok(
  $$select public.registrar_avaliacao_evento(9402, 5::smallint, 'programacao', true)$$,
  '23514', 'registrar_avaliacao_evento: avaliação disponível apenas após o início do evento',
  'avaliação de evento futuro é recusada (achado heurístico #7)');
select throws_ok(
  $$select public.registrar_avaliacao_evento(9403, 5::smallint, 'programacao', true)$$,
  '23503', 'registrar_avaliacao_evento: evento público não encontrado',
  'avaliação de evento não publicado é recusada');
select is(
  (public.registrar_avaliacao_evento(9401, 5::smallint, 'programacao', true) ->> 'ok')::bool,
  true, 'avaliação pós-início com consentimento é gravada');
select is(
  (public.registrar_avaliacao_evento(9401, 3::smallint, 'acesso_transporte', true) ->> 'ok')::bool,
  true, 'segunda avaliação com tema acesso_transporte é gravada');

-- ============ 3. Buscas sem resultado e uso agregado sem PII ============
select throws_ok(
  $$select public.registrar_busca_vazia('ab')$$,
  '22023', 'registrar_busca_vazia: informe um termo com ao menos 3 caracteres',
  'termo muito curto (<3) é recusado');
select is((public.registrar_busca_vazia('  Maracatu   Nação  ') ->> 'ok')::bool, true,
  'registra busca sem resultado normalizada');
select is((public.registrar_busca_vazia('maracatu nação') ->> 'ok')::bool, true,
  'repetição do mesmo termo agrega no mesmo contador');

select throws_ok(
  $$select public.registrar_evento_uso('invalido', 9401, 'Benfica')$$,
  '22023', 'registrar_evento_uso: tipo deve ser qr, convite ou rota',
  'tipo de uso inválido é recusado');
select is((public.registrar_evento_uso('qr', 9401, 'Benfica') ->> 'ok')::bool, true,
  'registra leitura de QR por polo');
select is((public.registrar_evento_uso('qr', 9401, 'Benfica') ->> 'ok')::bool, true,
  'agrega segunda leitura de QR no mesmo polo');
select is((public.registrar_evento_uso('convite', 9401, 'Benfica') ->> 'ok')::bool, true,
  'registra abertura de convite');
select is((public.registrar_evento_uso('rota', 9401, 'Benfica') ->> 'ok')::bool, true,
  'registra consulta de rota');
reset role;

-- ============ 4. Painel do Carnaval (T1): acesso restrito e agregação correta ============
set local role authenticated;
set local request.jwt.claims to '{"sub":"66666666-6666-4666-8666-666666666662"}';
select throws_ok(
  $$select public.resumo_painel_carnaval(7)$$,
  '42501', 'resumo_painel_carnaval: operador sem vínculo de curador ativo',
  'authenticated sem vínculo não lê resumo do painel');

set local request.jwt.claims to '{"sub":"66666666-6666-4666-8666-666666666661"}';
insert into t select 'resumo', public.resumo_painel_carnaval(7);

select is(
  (select valor -> 'uso_por_tipo' from t where nome = 'resumo'),
  '{"qr": 2, "convite": 1, "rota": 1}'::jsonb,
  'resumo agrega uso por tipo corretamente');
select is(
  (select (valor -> 'avaliacoes' ->> 'total')::int from t where nome = 'resumo'),
  2, 'resumo soma avaliações');
select is(
  (select (valor -> 'avaliacoes' ->> 'media')::numeric from t where nome = 'resumo'),
  4.00::numeric, 'resumo calcula média das avaliações');
select is(
  (select (valor -> 'buscas_sem_resultado' -> 0 ->> 'total')::int from t where nome = 'resumo'),
  2, 'resumo agrega buscas sem resultado por termo');
reset role;

select * from finish();
rollback;
