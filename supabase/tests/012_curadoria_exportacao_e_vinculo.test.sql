-- P2 (M3: U3.1/U3.3/U4.2/U4.3) — unicidade do vínculo institucional, proteção
-- TOCTOU na confirmação, gate de versão e exportação/download CSV 29 colunas
-- com paridade SHA-256 contra @farol/compat-csv.

begin;
select plan(33);

-- ============ Fixtures ============
create temp table t (nome text primary key, valor jsonb);
grant all on t to authenticated, service_role;

insert into auth.users (id, aud, role, email, created_at, updated_at)
values ('44444444-4444-4444-4444-444444444441', 'authenticated', 'authenticated',
        'curador-p2@teste.local', now(), now()),
       ('44444444-4444-4444-4444-444444444442', 'authenticated', 'authenticated',
        'sem-vinculo-p2@teste.local', now(), now());

insert into public.users (id, email, is_active, role)
values (9201, 'curador-p2@teste.local', true, 'curator');

insert into private.curator_identities (auth_user_id, user_id)
values ('44444444-4444-4444-4444-444444444441', 9201);

insert into public.sources (id, slug, name, kind)
values (9201, 'p2-fonte', 'Fonte P2', 'ticket_platform');

insert into public.spaces (id, mapas_space_id, source_name, normalized_name)
values (9201, 'sp-9201', 'Teatro Aceito', 'teatro aceito');

-- 3 eventos: 9201 e 9202 serão aprovados e exportados; 9203 será aprovado na
-- versão 1 e terá version=2 depois (deve ficar bloqueado por gate de versão).
insert into public.events (
  id, source_id, external_id, title, description, starts_at, ends_at,
  venue_name, is_free, source_url, avatar_url, raw_json, version
) values
  (
    9201, 9201, 'p2-ev-1',
    'Café; "Azul"',
    '<p>Primeira &amp; segunda</p>' || E'\n' || '<p><b>=</b>' || repeat('🎵', 10) || '</p>',
    '2026-10-10T22:00:00Z', '2026-10-11T04:00:00Z',
    'Local Sobrescrito', true,
    'https://www.sympla.com.br/evento/a/1?x=1;y=2',
    'https://img.sympla.com.br/a.jpg',
    '{}'::jsonb, 1
  ),
  (
    9202, 9201, 'p2-ev-2',
    '=HYPERLINK("http://evil")',
    'Texto simples',
    '2026-10-11T02:59:00Z', null,
    '@Sala Fallback', false,
    null, null, '{}'::jsonb, 1
  ),
  (
    9203, 9201, 'p2-ev-3',
    'Evento que mudou após aprovação',
    'Versão 1',
    '2026-10-12T20:00:00Z', null,
    'Centro', false,
    null, null, '{}'::jsonb, 1
  );

insert into public.event_space_candidates (
  event_id, space_id, score, rank, algorithm_version, curator_decision
) values (9201, 9201, 0.9900, 1, 'v1', 'accepted');

-- Retrato da agenda pública antes das operações (não pode mudar).
select set_config(
  'farol.p2_agenda_antes',
  (select count(*)::text from public.eventos),
  true
);

-- ============ Privilégios das novas RPCs ============
select ok(has_function_privilege('service_role',
  'public.confirmar_incorporacao_destino(int,text,text,text,bool)', 'execute'),
  'service_role executa confirmar_incorporacao_destino');
select ok(not has_function_privilege('anon',
  'public.confirmar_incorporacao_destino(int,text,text,text,bool)', 'execute'),
  'anon não executa confirmar_incorporacao_destino');
select ok(not has_function_privilege('authenticated',
  'public.confirmar_incorporacao_destino(int,text,text,text,bool)', 'execute'),
  'authenticated não executa confirmar_incorporacao_destino');
select ok(has_function_privilege('authenticated',
  'public.gerar_exportacao_mapas(uuid,text)', 'execute'),
  'authenticated executa gerar_exportacao_mapas');
select ok(not has_function_privilege('anon',
  'public.gerar_exportacao_mapas(uuid,text)', 'execute'),
  'anon não executa gerar_exportacao_mapas');
select ok(not has_function_privilege('service_role',
  'public.gerar_exportacao_mapas(uuid,text)', 'execute'),
  'service_role não gera exportação sem autoria de curador');
select ok(has_function_privilege('authenticated',
  'public.baixar_exportacao_csv(int)', 'execute'),
  'authenticated executa baixar_exportacao_csv');
select ok(not has_function_privilege('anon',
  'public.baixar_exportacao_csv(int)', 'execute'),
  'anon não baixa exportação');

-- ============ Curadoria grava decidedVersion; recoleta trava gate ============
set local role authenticated;
set local request.jwt.claims to '{"sub":"44444444-4444-4444-4444-444444444441"}';

select is(
  (public.curar_evento(9201, 1, 'approved') -> 'curation_error' ->> 'decidedVersion')::int,
  1, 'curar_evento registra decidedVersion = 1');
select is(
  (public.curar_evento(9202, 1, 'approved') -> 'curation_error' ->> 'decidedVersion')::int,
  1, 'curar_evento aprova evento 9202 na versão 1');
select is(
  (public.curar_evento(9203, 1, 'approved') -> 'curation_error' ->> 'decidedVersion')::int,
  1, 'curar_evento aprova evento 9203 na versão 1');

-- Simula recoleta que alterou 9203 (version sobe para 2, decidedVersion segue 1).
reset role;
update public.events set title = 'Título alterado pela recoleta', version = 2 where id = 9203;

-- ============ Gate de versão na incorporação + unicidade de destino ============
set local role authenticated;
set local request.jwt.claims to '{"sub":"44444444-4444-4444-4444-444444444441"}';

select throws_ok(
  $$select public.registrar_incorporacao(9203, 'ceara', 'mapa-cultural-ce', '7703')$$,
  '23505', 'registrar_incorporacao: evento alterado após aprovação; aprove a versão atual',
  'incorporação é recusada quando version divergiu da aprovação');

select is(
  public.registrar_incorporacao(9201, 'ceara', 'mapa-cultural-ce', '7701') ->> 'estado',
  'registrado', 'evento 9201 registra vínculo 7701');

select throws_ok(
  $$select public.registrar_incorporacao(9202, 'ceara', 'mapa-cultural-ce', '7701')$$,
  '23505', null,
  'segundo evento não pode apontar para o mesmo (base, tipo_entidade, mapas_id)');

-- ============ Proteção TOCTOU em confirmar_incorporacao_destino ============
-- Curador corrige 9201 de 7701 para 7702 antes da fase 2 da confirmação.
select is(
  public.registrar_incorporacao(9201, 'ceara', 'mapa-cultural-ce', '7702') ->> 'mapas_id',
  '7702', 'curador atualiza mapas_id para 7702');
reset role;

set local role service_role;
select throws_ok(
  $$select public.confirmar_incorporacao_destino(9201, 'ceara', 'mapa-cultural-ce', '7701', true)$$,
  'PT409', 'confirmar_incorporacao_destino: vínculo alterado durante a conferência',
  'confirmação com mapas_id antigo (7701) é recusada com PT409');
select is(
  (select estado from public.vinculos_institucionais where event_id = 9201),
  'registrado', 'vínculo permanece registrado após recusa TOCTOU');
select is(
  public.confirmar_incorporacao_destino(9201, 'ceara', 'mapa-cultural-ce', '7702', true) ->> 'estado',
  'confirmado', 'confirmação com o destino atual (7702) é aceita');
reset role;

-- ============ Exportação CSV 29 colunas: acesso, paridade SHA-256, replay ============
set local role authenticated;
set local request.jwt.claims to '{"sub":"44444444-4444-4444-4444-444444444442"}';
select throws_ok(
  $$select public.gerar_exportacao_mapas('77000000-0000-4000-8000-000000000001'::uuid)$$,
  '42501', 'gerar_exportacao_mapas: operador sem vínculo de curador ativo',
  'authenticated sem vínculo não gera exportação');

set local request.jwt.claims to '{"sub":"44444444-4444-4444-4444-444444444441"}';
insert into t
select 'exp1', public.gerar_exportacao_mapas('77000000-0000-4000-8000-000000000001'::uuid);

select is((select (valor ->> 'row_count')::int from t where nome = 'exp1'), 2,
  'exportação inclui 9201 e 9202 e exclui 9203 (revisão desatualizada)');
select is((select valor ->> 'schema_version' from t where nome = 'exp1'), 'mapas-eventos-v1',
  'schema_version é mapas-eventos-v1');
-- Paridade byte-a-byte (U4.2): mesmo SHA-256 produzido por @farol/compat-csv.
select is(
  (select valor ->> 'checksum_sha256' from t where nome = 'exp1'),
  'a3656a1037442865bccccb0b2c00f46a86465d4a64e9a2935a329de2c5ca48fe',
  'SHA-256 do CSV SQL bate byte-a-byte com @farol/compat-csv');

-- Replay idempotente com o mesmo run_key devolve exatamente o mesmo lote.
insert into t
select 'exp1_replay', public.gerar_exportacao_mapas('77000000-0000-4000-8000-000000000001'::uuid);
select is((select valor from t where nome = 'exp1_replay'), (select valor from t where nome = 'exp1'),
  'replay com mesmo run_key devolve o mesmo resultado sem duplicar');

-- Nova chave sem elegíveis restantes é recusada sem criar exportação vazia.
select throws_ok(
  $$select public.gerar_exportacao_mapas('77000000-0000-4000-8000-000000000002'::uuid)$$,
  'P0002', 'gerar_exportacao_mapas: nenhum evento elegível para exportação',
  'sem elegíveis restantes (9203 segue bloqueado por versão), recusa com P0002');

-- Estados dos eventos e export_items gravados corretamente.
reset role;
select is(
  (select export_status from public.events where id = 9201),
  'exported', 'evento 9201 marcado como exported');
select is(
  (select export_status from public.events where id = 9203),
  'not_exported', 'evento 9203 com revisão desatualizada permanece not_exported');
select is(
  (select result ->> 'spaceSource' from public.export_items
   where export_id = (select (valor ->> 'export_id')::int from t where nome = 'exp1')
     and event_id = 9201),
  'accepted', 'export_items registra spaceSource=accepted para espaço aceito');
select is(
  (select result ->> 'spaceSource' from public.export_items
   where export_id = (select (valor ->> 'export_id')::int from t where nome = 'exp1')
     and event_id = 9202),
  'venue_name', 'export_items registra spaceSource=venue_name no fallback');

-- Rejeitar/editar o evento depois NÃO altera os bytes armazenados no download.
update public.events set title = 'Editado depois', curation_status = 'rejected' where id = 9201;

set local role authenticated;
set local request.jwt.claims to '{"sub":"44444444-4444-4444-4444-444444444441"}';
insert into t
select 'dl1', public.baixar_exportacao_csv((select (valor ->> 'export_id')::int from t where nome = 'exp1'));

select is(
  (select valor ->> 'checksum_sha256' from t where nome = 'dl1'),
  'a3656a1037442865bccccb0b2c00f46a86465d4a64e9a2935a329de2c5ca48fe',
  'download preserva checksum imutável após edição/rejeição posterior');
select is(
  encode(sha256(decode((select valor ->> 'csv_content_base64' from t where nome = 'dl1'), 'base64')), 'hex'),
  'a3656a1037442865bccccb0b2c00f46a86465d4a64e9a2935a329de2c5ca48fe',
  'bytes base64 decodificados batem com o checksum SHA-256');
select throws_ok(
  $$select csv_content_base64 from public.exports$$,
  '42501', null,
  'csv_content_base64 continua fora do SELECT direto da tabela');

-- Curador desativado perde acesso ao download mesmo com JWT vigente.
reset role;
update public.users set is_active = false where id = 9201;
set local role authenticated;
set local request.jwt.claims to '{"sub":"44444444-4444-4444-4444-444444444441"}';
select throws_ok(
  format($$select public.baixar_exportacao_csv(%s)$$, (select valor ->> 'export_id' from t where nome = 'exp1')),
  '42501', 'baixar_exportacao_csv: operador sem vínculo de curador ativo',
  'curador desativado perde acesso ao download');
reset role;

-- Agenda pública não foi alterada por curadoria nem exportação.
select is(
  (select count(*)::text from public.eventos),
  current_setting('farol.p2_agenda_antes'),
  'curadoria e exportação não escrevem na agenda pública');

select * from finish();
rollback;
