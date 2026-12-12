-- C1.3 — concessão de execução, gravação com lease, finalização e resumo de
-- cobertura (Sympla). Ver supabase/migrations/20261120000100_crawler_job.sql.

begin;
select plan(43);

-- ============ Fixtures (transação com rollback) ============
create temp table t (nome text primary key, valor jsonb);
grant all on t to service_role;
grant select on t to anon, authenticated;

insert into public.sources (slug, name, kind, is_active)
values ('sympla', 'Sympla', 'ticket_platform', true)
on conflict (slug) do update set is_active = true;

insert into auth.users (id, aud, role, email, created_at, updated_at)
values ('33333333-3333-3333-3333-333333333331', 'authenticated', 'authenticated',
        'curador-cobertura@teste.local', now(), now()),
       ('33333333-3333-3333-3333-333333333332', 'authenticated', 'authenticated',
        'sem-curador-cobertura@teste.local', now(), now());

insert into public.users (id, email, is_active, role)
values (9111, 'curador-cobertura@teste.local', true, 'curator');

insert into private.curator_identities (auth_user_id, user_id)
values ('33333333-3333-3333-3333-333333333331', 9111);

-- ============ Assinatura e privilégios ============
select has_function('public', 'conceder_execucao_coleta', array['text', 'int4'],
  'conceder_execucao_coleta(text, int) existe');
select has_function('public', 'finalizar_execucao_coleta',
  array['int4', 'uuid', 'text', 'jsonb', 'jsonb'],
  'finalizar_execucao_coleta(int,uuid,text,jsonb,jsonb) existe');
select has_function('public', 'registrar_coleta_com_lease',
  array['int4', 'uuid', 'uuid', 'jsonb'],
  'registrar_coleta_com_lease(int,uuid,uuid,jsonb) existe');
select has_function('public', 'resumo_cobertura_fontes',
  'resumo_cobertura_fontes() existe');
select ok(has_function_privilege('service_role',
  'public.conceder_execucao_coleta(text,int)', 'execute'), 'service_role concede');
select ok(not has_function_privilege('anon',
  'public.conceder_execucao_coleta(text,int)', 'execute'), 'anon não concede');
select ok(not has_function_privilege('authenticated',
  'public.conceder_execucao_coleta(text,int)', 'execute'), 'authenticated não concede');
select ok(has_function_privilege('service_role',
  'public.finalizar_execucao_coleta(int,uuid,text,jsonb,jsonb)', 'execute'),
  'service_role finaliza');
select ok(not has_function_privilege('anon',
  'public.finalizar_execucao_coleta(int,uuid,text,jsonb,jsonb)', 'execute'),
  'anon não finaliza');
select ok(has_function_privilege('service_role',
  'public.registrar_coleta_com_lease(int,uuid,uuid,jsonb)', 'execute'),
  'service_role grava com lease');
select ok(not has_function_privilege('anon',
  'public.registrar_coleta_com_lease(int,uuid,uuid,jsonb)', 'execute'),
  'anon não grava com lease');
select ok(not has_function_privilege('authenticated',
  'public.registrar_coleta_com_lease(int,uuid,uuid,jsonb)', 'execute'),
  'authenticated não grava com lease');
select ok(has_function_privilege('authenticated',
  'public.resumo_cobertura_fontes()', 'execute'),
  'authenticated consulta resumo de cobertura');
select ok(not has_function_privilege('anon',
  'public.resumo_cobertura_fontes()', 'execute'),
  'anon não consulta resumo de cobertura');

-- ============ Quem não é service_role não executa ============
set local role anon;
select throws_ok(
  $$select public.conceder_execucao_coleta('sympla', 1080)$$,
  '42501', null, 'anon não executa conceder_execucao_coleta');
reset role;

-- ============ Fonte desconhecida ============
set local role service_role;
select throws_ok(
  $$select public.conceder_execucao_coleta('fonte-inexistente', 1080)$$,
  '22023', 'conceder_execucao_coleta: fonte desconhecida', 'fonte desconhecida é recusada');
reset role;

-- ============ Concessão simples ============
set local role service_role;
insert into t
select 'c1', public.conceder_execucao_coleta('sympla', 1080);
reset role;

select ok((select (valor ->> 'job_run_id')::int > 0 from t where nome = 'c1'),
  'concessão devolve job_run_id');
select is((select status from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c1')),
  'running', 'job_run criado como running');
select is((select job_type from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c1')),
  'crawl', 'job_type é crawl, distinto de collect');

-- ============ Segunda concessão concorrente é recusada ============
set local role service_role;
select throws_ok(
  $$select public.conceder_execucao_coleta('sympla', 1080)$$,
  '55P03', null, 'segunda concessão com lease ativo é recusada');
reset role;

-- ============ Gravação com lease (válida e lock_key errado) ============
set local role service_role;
select throws_ok(
  format(
    $$select public.registrar_coleta_com_lease(%s, gen_random_uuid(), gen_random_uuid(), '[{"external_id":"lease-1","title":"Show","raw_json":{}}]'::jsonb)$$,
    (select valor ->> 'job_run_id' from t where nome = 'c1')
  ),
  '42501', 'registrar_coleta_com_lease: lock_key não corresponde à concessão',
  'gravação com lock_key errado é recusada');

insert into t
select 'g1', public.registrar_coleta_com_lease(
  (select (valor ->> 'job_run_id')::int from t where nome = 'c1'),
  (select (valor ->> 'lock_key')::uuid from t where nome = 'c1'),
  '63000000-0000-4000-8000-000000000111'::uuid,
  '[{"external_id":"lease-1","title":"Show sob lease","raw_json":{}}]'::jsonb
);
reset role;

select is((select (valor ->> 'inseridos')::int from t where nome = 'g1'), 1,
  'gravação com lease ativa persiste o evento');
select is((select (details ->> 'crawl_job_run_id')::int from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'g1')),
  (select (valor ->> 'job_run_id')::int from t where nome = 'c1'),
  'job_run filho de escrita referencia o crawl pai');

-- ============ Finalização com lock_key errado é recusada ============
set local role service_role;
select throws_ok(
  format(
    $$select public.finalizar_execucao_coleta(%s, gen_random_uuid(), 'succeeded', '{}'::jsonb, null)$$,
    (select valor ->> 'job_run_id' from t where nome = 'c1')
  ),
  '42501', 'finalizar_execucao_coleta: lock_key não corresponde à concessão',
  'lock_key errado é recusado');
reset role;

-- ============ Finalização correta ============
set local role service_role;
insert into t
select 'f1', public.finalizar_execucao_coleta(
  (select (valor ->> 'job_run_id')::int from t where nome = 'c1'),
  (select (valor ->> 'lock_key')::uuid from t where nome = 'c1'),
  'succeeded', '{"candidatos": 3}'::jsonb, null
);
reset role;

select is((select valor ->> 'status' from t where nome = 'f1'), 'succeeded',
  'finalização devolve o status gravado');
select is((select status from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c1')),
  'succeeded', 'job_run fecha como succeeded');
select ok((select finished_at is not null from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c1')),
  'finished_at gravado');

-- ============ Replay da finalização é idempotente ============
set local role service_role;
insert into t
select 'f2', public.finalizar_execucao_coleta(
  (select (valor ->> 'job_run_id')::int from t where nome = 'c1'),
  (select (valor ->> 'lock_key')::uuid from t where nome = 'c1'),
  'failed', '{}'::jsonb, '{"motivo": "nao deveria gravar"}'::jsonb
);
reset role;

select is((select valor from t where nome = 'f2'), (select valor from t where nome = 'f1'),
  'replay devolve o mesmo resultado, sem reabrir com outro status');
select is((select status from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c1')),
  'succeeded', 'replay não sobrescreve o status já fechado');

-- ============ Nova concessão após a anterior fechar ============
set local role service_role;
insert into t
select 'c2', public.conceder_execucao_coleta('sympla', 1080);
reset role;

select ok((select (valor ->> 'job_run_id')::int from t where nome = 'c2')
          <> (select (valor ->> 'job_run_id')::int from t where nome = 'c1'),
  'nova concessão depois de fechar a anterior cria outro job_run');

-- ============ Lease expirada libera nova concessão e fecha a antiga ============
update public.job_runs
set details = jsonb_set(details, '{expira_em}', to_jsonb(now() - interval '1 minute'))
where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c2');

set local role service_role;
insert into t
select 'c3', public.conceder_execucao_coleta('sympla', 1080);
reset role;

select ok((select (valor ->> 'job_run_id')::int from t where nome = 'c3')
          <> (select (valor ->> 'job_run_id')::int from t where nome = 'c2'),
  'lease expirada não bloqueia nova concessão');
select is((select status from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c2')),
  'failed', 'concessão expirada e nunca finalizada é fechada como failed');
select is((select error ->> 'motivo' from public.job_runs
           where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c2')),
  'lease_expirada_sem_finalizacao', 'motivo do fechamento automático é registrado');

-- ============ Finalizar concessão já reaped por outra é recusado (não replay 200) ============
set local role service_role;
select throws_ok(
  format(
    $$select public.finalizar_execucao_coleta(%s, '%s'::uuid, 'succeeded', '{}'::jsonb, null)$$,
    (select valor ->> 'job_run_id' from t where nome = 'c2'),
    (select valor ->> 'lock_key' from t where nome = 'c2')
  ),
  '55P03', 'finalizar_execucao_coleta: concessão expirada; outra pode já estar em curso',
  'finalizar concessão fechada por expiração continua recusado'
);
reset role;

-- ============ Finalizar e gravar com concessão expirada é recusado ============
update public.job_runs
set details = jsonb_set(details, '{expira_em}', to_jsonb(now() - interval '1 minute'))
where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c3');

set local role service_role;
select throws_ok(
  format(
    $$select public.registrar_coleta_com_lease(%s, '%s'::uuid, gen_random_uuid(), '[{"external_id":"lease-exp","title":"Atrasado","raw_json":{}}]'::jsonb)$$,
    (select valor ->> 'job_run_id' from t where nome = 'c3'),
    (select valor ->> 'lock_key' from t where nome = 'c3')
  ),
  '55P03', 'registrar_coleta_com_lease: concessão expirada ou encerrada; gravação recusada',
  'gravação com lease expirada é recusada sem escrever'
);
select throws_ok(
  format(
    $$select public.finalizar_execucao_coleta(%s, '%s'::uuid, 'succeeded', '{}'::jsonb, null)$$,
    (select valor ->> 'job_run_id' from t where nome = 'c3'),
    (select valor ->> 'lock_key' from t where nome = 'c3')
  ),
  '55P03', 'finalizar_execucao_coleta: concessão expirada; outra pode já estar em curso',
  'finalizar uma concessão já expirada é recusado'
);
reset role;

-- ============ Fonte inativa não concede nem grava sob lease anterior ============
set local role service_role;
insert into t
select 'c4', public.conceder_execucao_coleta('sympla', 1080);
reset role;

update public.sources set is_active = false where slug = 'sympla';
set local role service_role;
select throws_ok(
  $$select public.conceder_execucao_coleta('sympla', 1080)$$,
  '55000', 'conceder_execucao_coleta: fonte inativa', 'fonte inativa não concede');
select throws_ok(
  format(
    $$select public.registrar_coleta_com_lease(%s, '%s'::uuid, gen_random_uuid(), '[{"external_id":"lease-inativa","title":"Inativa","raw_json":{}}]'::jsonb)$$,
    (select valor ->> 'job_run_id' from t where nome = 'c4'),
    (select valor ->> 'lock_key' from t where nome = 'c4')
  ),
  '55000', 'registrar_coleta_com_lease: fonte inativa',
  'gravação é recusada se a fonte foi desativada durante o run'
);
reset role;

-- ============ Resumo de cobertura: RLS, sem contagem dupla e erro preservado ============
update public.job_runs
set started_at = now() + interval '5 minutes'
where id = (select (valor ->> 'job_run_id')::int from t where nome = 'c1');

insert into public.job_runs (job_type, source_id, status, owner)
values ('crawl', null, 'skipped', 'teste-sem-fonte');

set local role anon;
select throws_ok(
  $$select * from public.resumo_cobertura_fontes()$$,
  '42501', null, 'anon não consulta resumo_cobertura_fontes');
reset role;

set local role authenticated;
set local request.jwt.claims to '{"sub":"33333333-3333-3333-3333-333333333332"}';
select is((select count(*) from public.resumo_cobertura_fontes()), 0::bigint,
  'authenticated sem vínculo de curador vê zero linhas na cobertura');

set local request.jwt.claims to '{"sub":"33333333-3333-3333-3333-333333333331"}';
select is((select succeeded from public.resumo_cobertura_fontes() where slug = 'sympla'), 1::bigint,
  'job_run filho de escrita não é contado duas vezes em succeeded');
select is((select ultimo_erro_detalhe ->> 'motivo' from public.resumo_cobertura_fontes() where slug = 'sympla'),
  'lease_expirada_sem_finalizacao',
  'sucesso mais recente preserva o último erro na cobertura');
select is((select nome from public.resumo_cobertura_fontes() where slug is null),
  'Sem fonte',
  'execução sem fonte aparece agrupada como Sem fonte');
reset role;

select * from finish();
rollback;
