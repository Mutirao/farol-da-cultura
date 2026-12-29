-- M3 — Conta compartilhada: no base.mutirao.org.br toda conta da Rede é `authenticated`, e
-- current_curator() é a única barreira do Farol. Uma conta com telefone confirmado, sem
-- e-mail e sem linha em private.curator_identities não lê nem escreve nada além do que o
-- público sem login já pode. Ver docs/plans/2026-12-29-farol-no-base-mutirao.md.
--
-- As seções 1 e 2 leem o catálogo: tabela, sequência ou RPC nova que se abra para
-- `authenticated` quebra a lista, e quem a criou precisa decidir em que grupo ela entra.

begin;
select plan(57);

-- ============ Fixtures (transação com rollback) ============
-- 1: curadora · 2: conta da Rede sem curadoria
insert into auth.users (id, aud, role, phone, phone_confirmed_at, created_at, updated_at)
values ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated',
        '5585900000001', now(), now(), now()),
       ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated',
        '5585900000002', now(), now(), now());

insert into public.users (id, email, is_active, role)
values (9251, 'curadora@teste.local', true, 'curator');
insert into private.curator_identities (auth_user_id, user_id)
values ('11111111-1111-1111-1111-111111111111', 9251);

insert into public.sources (id, slug, name) values (9251, 'fonte-025', 'Fonte 025');
insert into public.events (id, source_id, external_id, title, raw_json)
values (9251, 9251, 'ext-025', 'Evento coletado', '{}'::jsonb);
insert into public.spaces (id, mapas_space_id, normalized_name)
values (9251, '9251', 'espaco 025');
insert into public.job_runs (id, job_type, source_id, status, owner)
values (9251, 'collect', 9251, 'succeeded', 'teste-025');
insert into public.exports (id, checksum_sha256, schema_version, created_by, row_count)
values (9251, 'abc', 'v1', 'curadora@teste.local', 1);
insert into private.vinculos_institucionais (event_id, instancia, base, mapas_id, registrado_por)
values (9251, 'mapa-cultural-ce', 'mapa-cultural-ce', '9251', 9251);

insert into public.instancias_oficiais (slug, nome, base, site_url, api_url, fuso, ativa)
values ('instancia-025', 'Instância inativa', 'instancia-025', 'https://teste.invalid',
        'https://teste.invalid', 'America/Fortaleza', false);
insert into public.avisos_publicos (id, titulo, mensagem, publicado_por, ativo, expira_em)
overriding system value
values (9251, 'Aviso no ar', 'Mensagem', 9251, true, null),
       (9252, 'Aviso encerrado', 'Mensagem', 9251, false, null),
       (9253, 'Aviso vencido', 'Mensagem', 9251, true, now() - interval '1 hour');

insert into public.espacos (id, fonte, id_externo, nome, publicado)
overriding system value
values (9251, 'mapa-cultural-ce', 'espaco-025', 'Espaço não publicado', false);
insert into public.eventos (id, fonte, id_externo, nome, publicado)
overriding system value
values (9251, 'mapa-cultural-ce', 'evento-025', 'Evento não publicado', false);
insert into public.eventos_datas (id, evento_id, espaco_id, id_externo, inicio)
overriding system value
values (9251, 9251, 9251, 'principal', '2030-01-10T22:00:00Z');

-- ============ 1. catálogo: tabelas, sequências e schemas ============
select ok(not has_schema_privilege('authenticated', 'private', 'usage, create'),
  'authenticated não entra no schema private');

select is_empty(
  $$select c.oid::regclass
    from pg_class c
    where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
      and c.relkind in ('r', 'v', 'm', 'p', 'f')
      and (has_table_privilege('authenticated', c.oid, 'insert, update, delete, truncate, references, trigger')
        or has_any_column_privilege('authenticated', c.oid, 'insert, update, references'))$$,
  'authenticated não escreve em nenhuma tabela do Farol');

-- Sem isto, a conta poderia avançar ou reposicionar ids (nextval/setval).
select is_empty(
  $$select c.oid::regclass
    from (select oid from pg_class
          where relkind = 'S'
            and relnamespace in ('public'::regnamespace, 'private'::regnamespace)
          offset 0) c
    cross join (values ('anon'), ('authenticated')) as papel (nome)
    where has_sequence_privilege(papel.nome, c.oid, 'usage, select, update')$$,
  'anon e authenticated não mexem em nenhuma sequência do Farol');

select is_empty(
  $$select c.oid::regclass
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and not c.relrowsecurity$$,
  'toda tabela de public tem RLS');

select is(
  (select array_agg(c.relname::text order by c.relname::text collate "C")
   from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p', 'f')
     and has_any_column_privilege('authenticated', c.oid, 'select')
     and not has_any_column_privilege('anon', c.oid, 'select')),
  array['events', 'exports', 'job_runs', 'sources', 'spaces', 'vinculos_institucionais'],
  'só estas seis se abrem para authenticated e não para o público (seção 3)');

-- ============ 2. catálogo: RPCs ============
select is(
  (select array_agg(p.oid::regprocedure::text order by p.proname::text collate "C")
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('authenticated', p.oid, 'execute')
     and not has_function_privilege('anon', p.oid, 'execute')),
  array[
    'baixar_exportacao_csv(integer)',
    'curar_evento(integer,integer,text)',
    'curar_eventos(jsonb,text)',
    'current_curator()',
    'encerrar_aviso_publico(bigint)',
    'gerar_exportacao_mapas(uuid,text)',
    'publicar_aviso_publico(text,text,text,text,bigint,timestamp with time zone)',
    'registrar_incorporacao(integer,text,text,text)',
    'resumo_cobertura_fontes()',
    'resumo_painel_carnaval(integer)'
  ],
  'RPCs de curadoria: todas testadas na seção 5');

select is(
  (select array_agg(p.oid::regprocedure::text order by p.proname::text collate "C")
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('authenticated', p.oid, 'execute')
     and has_function_privilege('anon', p.oid, 'execute')
     and not exists (select 1 from pg_depend d
                     where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')),
  array[
    'agenda_atualizada_em(text)',
    'agenda_categorias_jsonld(text)',
    'agenda_espacos_jsonld(bigint,integer,text)',
    'agenda_eventos_jsonld(bigint,integer,text)',
    'registrar_avaliacao_evento(bigint,smallint,text,boolean)',
    'registrar_busca_vazia(text)',
    'registrar_evento_uso(text,bigint,text)'
  ],
  'RPCs do app público: a conta da Rede tem o mesmo que o visitante sem login');

-- ============ 3. leitura ============
-- As claims imitam um token da Rede e ainda tentam se passar por curadora em campos que a
-- pessoa controla (user_metadata) ou que o Farol não pode usar (email).
set local role authenticated;
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated","phone":"5585900000002","email":"curadora@teste.local","user_metadata":{"role":"curator","user_id":9251}}';

select is(auth.uid(), '22222222-2222-2222-2222-222222222222'::uuid, 'a sessão é a da conta da Rede');
select is(public.current_curator(), null::integer, 'conta da Rede não é curadora');
select is_empty('select id from public.events', 'não lê events');
select is_empty('select id from public.sources', 'não lê sources');
select is_empty('select id from public.spaces', 'não lê spaces');
select is_empty('select id from public.job_runs', 'não lê job_runs');
select is_empty('select id from public.exports', 'não lê os metadados de exports');
select is_empty('select event_id from public.vinculos_institucionais', 'não lê vinculos_institucionais');
select throws_ok('select csv_content_base64 from public.exports', '42501', null, 'não lê o CSV de exports');
select throws_ok('select 1 from public.connectors', '42501', null, 'não lê connectors');
select throws_ok('select 1 from public.event_space_candidates', '42501', null, 'não lê event_space_candidates');
select throws_ok('select 1 from public.export_items', '42501', null, 'não lê export_items');
select throws_ok('select 1 from public.users', '42501', null, 'não lê users');
select throws_ok('select 1 from public.login_tokens', '42501', null, 'não lê login_tokens');

select is_empty($$select slug from public.instancias_oficiais where not ativa$$,
  'não vê instância oficial inativa');
select results_eq('select id from public.avisos_publicos where id between 9251 and 9253', array[9251::bigint],
  'só vê o aviso que está no ar para todos');
select is_empty('select id from public.eventos where id = 9251', 'não lê evento não publicado');
select is_empty('select id from public.eventos_datas where id = 9251', 'nem as datas dele');
select is_empty('select id from public.espacos where id = 9251', 'não lê espaço não publicado');

select throws_ok('select 1 from private.curator_identities', '42501', null, 'não lê private.curator_identities');
select throws_ok('select 1 from private.vinculos_institucionais', '42501', null, 'não lê private.vinculos_institucionais');
select throws_ok('select 1 from private.recibos_idempotencia', '42501', null, 'não lê private.recibos_idempotencia');
select throws_ok('select 1 from private.versao_importacao_agenda', '42501', null, 'não lê private.versao_importacao_agenda');
select throws_ok('select 1 from private.avaliacoes_eventos', '42501', null, 'não lê private.avaliacoes_eventos');
select throws_ok('select 1 from private.buscas_sem_resultado', '42501', null, 'não lê private.buscas_sem_resultado');
select throws_ok('select 1 from private.uso_agregado', '42501', null, 'não lê private.uso_agregado');

-- ============ 4. escrita, inclusive a autopromoção ============
select throws_ok(
  $$insert into private.curator_identities (auth_user_id, user_id)
    values ('22222222-2222-2222-2222-222222222222', 9251)$$,
  '42501', null, 'não se vincula como curadora');
select throws_ok(
  $$insert into public.users (email, role) values ('eu@teste.local', 'curator')$$,
  '42501', null, 'não cria usuário curador');
select throws_ok($$update public.events set title = 'x' where id = 9251$$, '42501', null, 'não altera events');
select throws_ok('delete from public.events where id = 9251', '42501', null, 'não apaga events');
select throws_ok($$insert into public.eventos (fonte, id_externo, nome) values ('x', 'x', 'x')$$,
  '42501', null, 'não escreve na agenda pública');
select throws_ok($$update public.instancias_oficiais set ativa = true where slug = 'instancia-025'$$,
  '42501', null, 'não ativa instância');
select throws_ok($$update public.avisos_publicos set ativo = true where id = 9252$$,
  '42501', null, 'não reabre aviso');
select throws_ok($$select setval('public.events_id_seq', 1)$$, '42501', null, 'não reposiciona ids');

-- ============ 5. RPCs de curadoria ============
select throws_ok($$select public.curar_evento(9251, 1, 'approved')$$, '42501', null, 'curar_evento recusa');
select throws_ok($$select public.curar_eventos('[{"event_id":9251,"version":1}]', 'approved')$$,
  '42501', null, 'curar_eventos recusa');
select throws_ok(
  $$select public.gerar_exportacao_mapas('00000000-0000-4000-8000-000000000025', null)$$,
  '42501', null, 'gerar_exportacao_mapas recusa');
select throws_ok('select public.baixar_exportacao_csv(9251)', '42501', null, 'baixar_exportacao_csv recusa');
select throws_ok($$select public.publicar_aviso_publico('Aviso falso', 'Mensagem falsa')$$,
  '42501', null, 'publicar_aviso_publico recusa');
select throws_ok('select public.encerrar_aviso_publico(9251)', '42501', null, 'encerrar_aviso_publico recusa');
select throws_ok(
  $$select public.registrar_incorporacao(9251, 'mapa-cultural-ce', 'mapa-cultural-ce', '1')$$,
  '42501', null, 'registrar_incorporacao recusa');
select throws_ok('select public.resumo_painel_carnaval(7)', '42501', null, 'resumo_painel_carnaval recusa');
select is_empty('select * from public.resumo_cobertura_fontes()', 'resumo_cobertura_fontes vem vazio');

-- ============ 6. controle: as fixtures existem, e a curadora as vê ============
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","phone":"5585900000001"}';
select is(public.current_curator(), 9251, 'curadora só com telefone é reconhecida');
select results_eq(
  $$select (select count(*) from public.events where id = 9251)
         + (select count(*) from public.sources where id = 9251)
         + (select count(*) from public.spaces where id = 9251)
         + (select count(*) from public.job_runs where id = 9251)
         + (select count(*) from public.exports where id = 9251)$$,
  array[5::bigint], 'curadora lê as cinco tabelas de coleta');
select isnt_empty('select 1 from public.vinculos_institucionais where event_id = 9251',
  'curadora lê o vínculo institucional');
select isnt_empty($$select 1 from public.instancias_oficiais where slug = 'instancia-025'$$,
  'curadora vê a instância inativa');
select isnt_empty($$select 1 from public.resumo_cobertura_fontes() where slug = 'fonte-025'$$,
  'curadora recebe a cobertura');

-- ============ 7. nada mudou depois das tentativas ============
reset role;
select is((select title from public.events where id = 9251), 'Evento coletado', 'o evento ficou igual');
select is((select count(*) from private.curator_identities
           where auth_user_id = '22222222-2222-2222-2222-222222222222'), 0::bigint,
  'a conta da Rede segue sem vínculo');

select * from finish();
rollback;
