-- P3 (U1.5 + revisão 2026-11-30 de ADR-0007/§4.3) — catálogo de instâncias
-- oficiais, RLS, proteção contra subsite full-coverage e generalização do
-- guard + versionamento de `importar_agenda` para múltiplas instâncias.

begin;
select plan(33);

-- ============ Fixtures ============
insert into auth.users (id, aud, role, email, created_at, updated_at)
values ('55555555-5555-5555-5555-555555555551', 'authenticated', 'authenticated',
        'curador-p3@teste.local', now(), now());

insert into public.users (id, email, is_active, role)
values (9301, 'curador-p3@teste.local', true, 'curator');

insert into private.curator_identities (auth_user_id, user_id)
values ('55555555-5555-5555-5555-555555555551', 9301);

-- 1) Segunda instância independente com cobertura integral ativa.
insert into public.instancias_oficiais (
  slug, nome, base, site_url, api_url, fuso, cobertura_integral, ativa
) values (
  'mapa-cultural-ba', 'Mapa Cultural da Bahia', 'mapa-cultural-ba',
  'https://mapacultura.ba.gov.br', 'https://mapacultura.ba.gov.br',
  'America/Bahia', true, true
);

-- 2) Subsite em base compartilhada (cobertura_integral = false).
insert into public.instancias_oficiais (
  slug, nome, base, site_url, api_url, fuso, cobertura_integral, ativa
) values (
  'mapa-federal-subsite', 'Subsite Federal', 'mapa-federal',
  'https://subsite.mapas.cultura.gov.br', 'https://subsite.mapas.cultura.gov.br',
  'America/Sao_Paulo', false, true
);

-- 3) Instância full-coverage cadastrada mas ainda inativa (não habilitada).
insert into public.instancias_oficiais (
  slug, nome, base, site_url, api_url, fuso, cobertura_integral, ativa
) values (
  'mapa-cultural-pe', 'Mapa Cultural de Pernambuco', 'mapa-cultural-pe',
  'https://www.mapacultural.pe.gov.br', 'https://www.mapacultural.pe.gov.br',
  'America/Recife', true, false
);

-- ============ Invariante estrutural: subsite só é full-coverage se declarar o escopo ============
select throws_ok(
  $$insert into public.instancias_oficiais (slug, nome, base, site_url, api_url, fuso, cobertura_integral, ativa)
    values ('subsite-proibido', 'Subsite', 'base-mae', 'https://a.test', 'https://a.test', 'America/Sao_Paulo', true, true)$$,
  '23514', null,
  'subsite sem escopo (slug <> base, subsite_id nulo) não pode ter cobertura_integral = true');

-- ============ ADR-0010: as três fontes oficiais e o escopo de subsite ============
-- Nascem inativas na migração 20261212000200 e são ativadas pela 20261212000500
-- (decisão humana de 2026-12-13); os testes rodam depois de todas as migrações.
select is(
  (select row(base, subsite_id, cobertura_integral, ativa)::text
   from public.instancias_oficiais where slug = 'rede-das-artes'),
  '(mapas-minc,102,t,t)',
  'rede-das-artes: subsite 102 da base federal, integral e ativa');
select is(
  (select row(base, subsite_id, cobertura_integral, ativa)::text
   from public.instancias_oficiais where slug = 'mapas-tec-br'),
  '(mapas-tec-br,,t,t)',
  'mapas-tec-br: base própria, integral e ativa');
select is(
  (select count(*) from public.instancias_oficiais where ativa and slug in ('rede-das-artes', 'mapas-tec-br')),
  2::bigint, 'as fontes novas ficam ativas só pela migração de ativação');

select lives_ok(
  $$insert into public.instancias_oficiais (slug, nome, base, subsite_id, site_url, api_url, fuso, cobertura_integral, ativa)
    values ('subsite-escopado', 'Subsite com escopo', 'base-escopo', 7, 'https://e.test', 'https://e.test', 'America/Sao_Paulo', true, true)$$,
  'subsite com escopo declarado pode ser integral e ativo');
select throws_ok(
  $$insert into public.instancias_oficiais (slug, nome, base, subsite_id, site_url, api_url, fuso, cobertura_integral, ativa)
    values ('subsite-duplicado', 'Mesmo escopo', 'base-escopo', 7, 'https://f.test', 'https://f.test', 'America/Sao_Paulo', true, true)$$,
  '23505', null,
  'dois integrais ativos no mesmo (base, escopo) são recusados');
select lives_ok(
  $$insert into public.instancias_oficiais (slug, nome, base, subsite_id, site_url, api_url, fuso, cobertura_integral, ativa)
    values ('subsite-outro', 'Outro subsite', 'base-escopo', 8, 'https://g.test', 'https://g.test', 'America/Sao_Paulo', true, true),
           ('subsite-reserva', 'Mesmo escopo, inativo', 'base-escopo', 7, 'https://h.test', 'https://h.test', 'America/Sao_Paulo', true, false)$$,
  'outro escopo da mesma base, ou o mesmo escopo inativo, convivem');
select throws_ok(
  $$update public.instancias_oficiais set subsite_id = 0 where slug = 'subsite-outro'$$,
  '23514', null, 'subsite_id precisa ser positivo');

-- ============ RLS e privilégios ============
select is(
  (select c.relrowsecurity from pg_class c
   where c.oid = 'public.instancias_oficiais'::regclass),
  true, 'RLS habilitado em instancias_oficiais');

select ok(has_function_privilege('service_role', 'public.versao_agenda(text)', 'execute'),
  'service_role executa versao_agenda');
select ok(not has_function_privilege('anon', 'public.versao_agenda(text)', 'execute'),
  'anon não executa versao_agenda');
select ok(not has_function_privilege('authenticated', 'public.versao_agenda(text)', 'execute'),
  'authenticated não executa versao_agenda');

set local role anon;
select is(
  (select count(*) from public.instancias_oficiais where slug = 'mapa-cultural-ce'),
  1::bigint, 'anon lê instância ativa mapa-cultural-ce');
select is(
  (select count(*) from public.instancias_oficiais where slug = 'mapa-cultural-pe'),
  0::bigint, 'anon não vê instância inativa');
select is(
  (select count(*) from public.instancias_oficiais where slug in ('rede-das-artes', 'mapas-tec-br')),
  2::bigint, 'anon vê as fontes oficiais ativadas');
select throws_ok(
  $$insert into public.instancias_oficiais (slug, nome, base, site_url, api_url, fuso)
    values ('invasor', 'X', 'invasor', 'https://x.test', 'https://x.test', 'America/Fortaleza')$$,
  '42501', null, 'anon não insere em instancias_oficiais');
reset role;

set local role authenticated;
set local request.jwt.claims to '{"sub":"55555555-5555-5555-5555-555555555551"}';
select is(
  (select count(*) from public.instancias_oficiais where slug = 'mapa-cultural-pe'),
  1::bigint, 'curador ativo vê inclusive instâncias inativas');
select is(
  (select count(*) from public.instancias_oficiais where slug in ('rede-das-artes', 'mapas-tec-br')),
  2::bigint, 'curador ativo vê as fontes oficiais');
select throws_ok(
  $$update public.instancias_oficiais set ativa = true where slug = 'mapa-cultural-pe'$$,
  '42501', null, 'curador não altera instancias_oficiais diretamente');
reset role;

-- ============ Guard full-coverage e isolamento entre instâncias ============
set local role service_role;

select throws_ok(
  $$select public.importar_agenda('mapa-federal-subsite', '{}'::jsonb)$$,
  '22023', 'importar_agenda: fonte não autorizada para snapshot por janela',
  'subsite com cobertura_integral = false é recusado por importar_agenda');

select throws_ok(
  $$select public.importar_agenda('mapa-cultural-pe', '{}'::jsonb)$$,
  '22023', 'importar_agenda: fonte não autorizada para snapshot por janela',
  'instância full-coverage inativa é recusada por importar_agenda');

select throws_ok(
  $$select public.versao_agenda('sympla')$$,
  '22023', 'importar_agenda: fonte não autorizada para snapshot por janela',
  'versao_agenda recusa fonte de cobertura parcial');

select lives_ok(
  $$select public.versao_agenda('rede-das-artes')$$,
  'rede-das-artes ativada é aceita pelo guard de versão');
select lives_ok(
  $$select public.importar_agenda('subsite-escopado', '{
    "janela": {"de": "2030-07-01T03:00:00Z", "ate": "2030-08-01T03:00:00Z"},
    "eventos": [{"id_externo": "p3-200", "nome": "Evento do subsite",
      "datas": [{"id_externo": "d1", "inicio": "2030-07-10T22:00:00Z"}]}]
  }'::jsonb)$$,
  'subsite integral com escopo declarado importa a própria agenda');

select set_config('pgtap.v_ce_antes', public.versao_agenda('mapa-cultural-ce')::text, true);
select is(public.versao_agenda('mapa-cultural-ba'), 0::bigint,
  'nova instância full-coverage começa na versão 0');

-- Mesmo id_externo ('p3-100') em duas bases distintas coexiste sem colisão.
select lives_ok(
  $$select public.importar_agenda('mapa-cultural-ce', '{
    "janela": {"de": "2030-07-01T03:00:00Z", "ate": "2030-08-01T03:00:00Z"},
    "eventos": [{"id_externo": "p3-100", "nome": "Evento CE",
      "datas": [{"id_externo": "d1", "inicio": "2030-07-10T22:00:00Z"}]}]
  }'::jsonb)$$,
  'importa evento p3-100 no Ceará');

select lives_ok(
  $$select public.importar_agenda('mapa-cultural-ba', '{
    "janela": {"de": "2030-07-01T03:00:00Z", "ate": "2030-08-01T03:00:00Z"},
    "eventos": [{"id_externo": "p3-100", "nome": "Evento BA",
      "datas": [
        {"id_externo": "d1", "inicio": "2030-07-10T22:00:00Z"},
        {"id_externo": "d2", "inicio": "2030-07-15T22:00:00Z"}
      ]}]
  }'::jsonb)$$,
  'importa evento com mesmo id_externo p3-100 na Bahia sem colidir');

select is(
  (select count(*) from public.eventos where id_externo = 'p3-100'),
  2::bigint, 'mesmo id_externo em duas instâncias vira duas linhas distintas');
select is(public.versao_agenda('mapa-cultural-ba'), 1::bigint,
  'versão da Bahia avançou para 1');
select is(public.versao_agenda('mapa-cultural-ce'), current_setting('pgtap.v_ce_antes')::bigint + 1,
  'versão do Ceará avançou independentemente da Bahia');

-- Snapshot da Bahia removendo d2 NÃO remove nenhuma data do Ceará.
select lives_ok(
  $$select public.importar_agenda('mapa-cultural-ba', '{
    "janela": {"de": "2030-07-01T03:00:00Z", "ate": "2030-08-01T03:00:00Z"},
    "versao_esperada": 1,
    "eventos": [{"id_externo": "p3-100", "nome": "Evento BA",
      "datas": [{"id_externo": "d1", "inicio": "2030-07-10T22:00:00Z"}]}]
  }'::jsonb)$$,
  'snapshot da Bahia com versao_esperada = 1 remove d2 só da Bahia');

select is(
  (select count(*) from public.eventos_datas d
   join public.eventos e on e.id = d.evento_id
   where e.fonte = 'mapa-cultural-ce' and e.id_externo = 'p3-100'),
  1::bigint, 'datas do Ceará permanecem intactas após snapshot da Bahia');

select is(public.versao_agenda('mapa-cultural-ba'), 2::bigint,
  'segunda importação da Bahia avança versão para 2');

reset role;
select * from finish();
rollback;
