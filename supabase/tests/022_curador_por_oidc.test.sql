-- T4 — Conta da Rede no painel: só e-mail verificado e igual ao do curador chega à conta
-- dele, e nenhuma conta nasce curadora. Ver 20261224000200_curador_por_oidc.sql.

begin;
select plan(17);

-- ============ Fixtures (transação com rollback) ============
-- 1: curadora ativa · 2: visitante · 3: curadora desativada
-- 4: está em public.users como curadora, mas nunca foi vinculada
insert into auth.users (id, aud, role, email, created_at, updated_at)
values ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated',
        'curadora@teste.local', now(), now()),
       ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated',
        'visitante@teste.local', now(), now()),
       ('33333333-3333-3333-3333-333333333333', 'authenticated', 'authenticated',
        'desativada@teste.local', now(), now()),
       ('44444444-4444-4444-4444-444444444444', 'authenticated', 'authenticated',
        'semvinculo@teste.local', now(), now());

insert into public.users (id, email, is_active, role)
values (9001, 'Curadora@teste.local', true, 'curator'),
       (9003, 'desativada@teste.local', false, 'curator'),
       (9004, 'semvinculo@teste.local', true, 'curator');

insert into private.curator_identities (auth_user_id, user_id)
values ('11111111-1111-1111-1111-111111111111', 9001),
       ('33333333-3333-3333-3333-333333333333', 9003);

-- Grava a identidade como o Auth grava no login; `dados` é o identity_data.
create function pg_temp.entrar (conta uuid, dados jsonb, provedor text default 'custom:conta-rede')
  returns void language sql as $$
  insert into auth.identities
    (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values ('sub-' || conta, conta, dados || jsonb_build_object('sub', 'sub-' || conta),
          provedor, now(), now(), now());
$$;

-- ============ 1. a função não é chamável por cliente ============
select ok(not has_function_privilege('anon', 'private.validar_identidade_conta_rede()', 'execute'),
  'anon não executa a função do gatilho');
select ok(not has_function_privilege('authenticated', 'private.validar_identidade_conta_rede()', 'execute'),
  'authenticated não executa a função do gatilho');

-- ============ 2. e-mail não verificado não vincula ============
select throws_ok(
  $$select pg_temp.entrar('11111111-1111-1111-1111-111111111111',
      '{"email":"curadora@teste.local","email_verified":false}')$$,
  'P0001', 'conta_rede_email_nao_verificado', 'e-mail não verificado é recusado');
select throws_ok(
  $$select pg_temp.entrar('11111111-1111-1111-1111-111111111111',
      '{"email":"curadora@teste.local"}')$$,
  'P0001', 'conta_rede_email_nao_verificado', 'sem email_verified é recusado');
select throws_ok(
  $$select pg_temp.entrar('22222222-2222-2222-2222-222222222222',
      '{"email":"visitante@teste.local","email_verified":false}')$$,
  'P0001', 'conta_rede_email_nao_verificado', 'vale também para quem não é curadora');

-- ============ 3. e-mail verificado, mas de outra pessoa ============
select throws_ok(
  $$select pg_temp.entrar('11111111-1111-1111-1111-111111111111',
      '{"email":"outra@teste.local","email_verified":true}')$$,
  'P0001', 'conta_rede_email_diferente_do_curador',
  'identidade de outro e-mail não entra na conta da curadora');
select is((select count(*) from auth.identities where provider = 'custom:conta-rede'), 0::bigint,
  'nenhuma recusa deixou identidade para trás');

-- ============ 4. e-mail verificado e igual entra ============
select lives_ok(
  $$select pg_temp.entrar('11111111-1111-1111-1111-111111111111',
      '{"email":"curadora@teste.local","email_verified":true}')$$,
  'e-mail verificado da curadora vincula, sem diferenciar maiúsculas');
select lives_ok(
  $$select pg_temp.entrar('22222222-2222-2222-2222-222222222222',
      '{"email":"visitante@teste.local","email_verified":true}')$$,
  'quem não é curadora ganha identidade');
select lives_ok(
  $$select pg_temp.entrar('33333333-3333-3333-3333-333333333333',
      '{"email":"desativada@teste.local","email_verified":true}')$$,
  'curadora desativada ganha identidade');
select lives_ok(
  $$select pg_temp.entrar('44444444-4444-4444-4444-444444444444',
      '{"email":"semvinculo@teste.local","email_verified":true}')$$,
  'curadora sem vínculo ganha identidade');

-- ============ 5. só a curadora ativa e já vinculada é curadora ============
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111"}';
select is(public.current_curator(), 9001, 'curadora ativa é reconhecida');
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222"}';
select is(public.current_curator(), null::integer, 'conta nova não nasce curadora');
set local request.jwt.claims to '{"sub":"33333333-3333-3333-3333-333333333333"}';
select is(public.current_curator(), null::integer, 'curadora desativada não é reconhecida');
set local request.jwt.claims to '{"sub":"44444444-4444-4444-4444-444444444444"}';
select is(public.current_curator(), null::integer, 'o login não cria o vínculo de curadora');
reset role;

-- ============ 6. o login seguinte revalida; outros provedores não mudam ============
select throws_ok(
  $$update auth.identities
      set identity_data = identity_data || '{"email":"nova@teste.local"}'
    where user_id = '11111111-1111-1111-1111-111111111111'
      and provider = 'custom:conta-rede'$$,
  'P0001', 'conta_rede_email_diferente_do_curador',
  'e-mail trocado no Dex deixa de entrar na conta da curadora');
select lives_ok(
  $$select pg_temp.entrar('11111111-1111-1111-1111-111111111111',
      '{"email":"curadora@teste.local","email_verified":false}', 'email')$$,
  'a identidade do login por código não passa pela regra');

select * from finish();
rollback;
