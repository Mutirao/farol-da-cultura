# M9 — Verificação independente da migração do Farol para base.mutirao.org.br

Data: 29/12/2026, entre 20h55 e 21h40 (-03), ou seja, 23h55–00h40 UTC. Verificador: subagente M9, que não fez a migração.
Plano: `docs/plans/2026-12-29-farol-no-base-mutirao.md` (main do farol-da-cultura, 63a2e58).
Decisão registrada no [ADR-0016](../adr/0016-farol-no-base-mutirao.md).
Regime: só leitura. As conexões SQL abriram com `PGOPTIONS='-c default_transaction_read_only=on'`
(num script de conexão fora do repositório). Os testes de papel rodaram em `begin read only … rollback`.
Não subi pilha local (`free -m`: 2622 MB disponíveis, abaixo de 3 GB), não reiniciei nada e não
escrevi em servidor, banco, repositório ou cluster. Os scripts SQL de leitura citados abaixo
(`auth-sem-curadoria.sql`, `acl-tab.sql`, `acl-funcoes.sql`, `comparar.sql`, `sequencias.sql`) e as saídas
brutas ficaram na máquina do verificador e não estão no repositório.

> Cópia do relatório do portão, levada ao repositório em 29/12/2026 (achado I6). O que foi corrigido
> depois está em [Correções depois do portão](#correções-depois-do-portão), no fim.

## Veredito por item

| Item                                        | Veredito                    | Evidência curta                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 MCP fechado por fora, aberto pelo túnel  | **PASS**                    | De fora, `/mcp`, `/api/mcp`, `/mcp/`, `/mcp?x=1` e `/%6Dcp` dão 403 (`/MCP` dá 401, do basic auth); pelo túnel `127.0.0.1:58321/mcp`, `initialize` devolve `serverInfo.name=supabase`, versão 0.15.0; rede.soberania.digital responde 302 → `/app` 200; nenhum contêiner do serviço publica porta no host                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| M2 backup diário                            | **PASS** (com ressalvas)    | `/etc/cron.d/backup-base-mutirao`: `40 5 * * * root …`, cron ativo, host em UTC; o sha256 do script instalado é igual ao do kit; `ultimo.dump` (23:49Z) é lido por `pg_restore --list` (rc 0, 1098 entradas, 25 TABLE DATA do Farol); `journalctl -t backup-base-mutirao` mostra 2 linhas `ok`; `backup-pull` tem `command="sudo /usr/local/sbin/entregar-backup-base",…,restrict`, o sudoers só libera esse script, que só faz `cat ultimo.dump`, e a conta está travada (`passwd -S` = L). PR gitops #7 OPEN, sem merge (registrado)                                                                                                                                                                                                                                                                                                                                           |
| M3/M5 migrações, RLS, ACL, função, advisors | **PASS**                    | 28 versões no base, iguais às 28 de `supabase/migrations` da main (`diff` vazio); 025 no CI do #23 (run 52638432834, head 9b25a82): `025_conta_compartilhada.sql .. ok`, `Files=25, Tests=641, Result: PASS`; `authenticated` com sub aleatório: `current_curator=NULL`, tabelas de curadoria com 0 linhas ou `permission denied`, `private` com `permission denied for schema`, 8 RPCs de curadoria dão `operador sem vínculo de curador ativo`, 3 dão `permission denied for function`; ACL de tabelas, políticas e corpo das funções iguais entre cloud e base, e as únicas diferenças vêm das 2 migrações que o cloud não tem; função: GET 405, POST sem token 401, POST com anon 403 `curador_necessario`, JWT forjado 403; advisors: 0 ERROR (security: 19 WARN e 9 INFO; performance: 14 INFO)                                                                            |
| M4 login do painel                          | **PASS**                    | O bundle do painel traz `https://base.mutirao.org.br`, o script `challenges.cloudflare.com/turnstile/v0/api.js?render=explicit` e a sitekey `0x4AAAAAAG_DO-nMBABuEqb3`, que a API da Cloudflare identifica como o widget `conta-da-rede` (managed, com painel.farol.app.br); o widget aparece no navegador (`cf-chl-widget-…_response`); `POST /auth/v1/otp` sem captcha dá 400 `captcha_failed`; o auth tem `GOTRUE_HOOK_PASSWORD_VERIFICATION_ATTEMPT_ENABLED=true` e `…_URI=pg-functions://postgres/public/conta_senha_so_com_totp` (também no compose do Coolify); a função dá `reject` para uuid aleatório e para as 6 contas (0 com TOTP verificado); `private.curator_identities` = 1 linha → `public.users` id 1 (ativo, role curator) → conta com `phone_confirmed_at`, provedores phone+email, sem ban; `current_curator()` com o sub dela = 1                         |
| M6 dados e sequências                       | **PASS**                    | Cloud: eventos=299, datas=509, espaços=88, ev_cat=301. Base: 300, 510, 89, 302. O resto é igual. O md5 das linhas tabela a tabela (multiconjunto de `md5(x::text)`) dá diferença só em 1 evento (id 2916, fonte `mapas-tec-br`, id_externo 9, procedência `rede-soberania-digital`) + 1 data + 1 espaço + 1 ev_cat, em `versao_importacao_agenda` (mapa-cultural-ce v21→v22 e mapas-tec-br v1→v2, escritos 23:56Z pela coleta do GitHub e pelo Job manual) e em `curator_identities` (recriada de propósito). md5 de `agenda_eventos_jsonld()` e `agenda_categorias_jsonld()` igual; o de `agenda_espacos_jsonld()` muda por causa do espaço novo; rede: 0 → 1. `sequencias.sql`: "nenhuma" atrasada nos dois                                                                                                                                                                    |
| M7 troca                                    | **PASS**                    | Os bundles de farol.app.br, agenda.soberania.digital e painel.farol.app.br citam `base.mutirao.org.br` e não citam `gdmfmgatgpabktnevhnz` nem `*.supabase.co`, e a chave embutida é a anon do base (sha 3b755283) nos três; imagens: farol-web e farol-web-rede `:63a2e58…`, CronJob farol-coleta `:474a757…`; Flux aplicou `main@sha1:56042c3` (Ready=True); CORS: preflight devolve o Origin para farol.app.br, agenda.soberania.digital e painel.farol.app.br; as variáveis do repo e do ambiente `coleta` apontam para o base, e o segredo `SUPABASE_SECRET_KEY` (env coleta) foi atualizado às 23:52:54Z; o Job `farol-coleta-manual-2055` completou (`eventos.criados=1`); a RPC rede pelo PostgREST devolve 1 evento (`evento/2916`), e a página /agenda mostra "1 evento encontrado"; coleta.yml run 52641076205 (63a2e58) success, com mapa-cultural-ce gravado no base |
| M8 cloud congelado                          | **PASS**                    | Conexão nova, sem PGOPTIONS, pelo pooler de sessão: `default_transaction_read_only=on`, `transaction_read_only=on`; `pg_db_role_setting` do banco `postgres` = `default_transaction_read_only=on`; a última escrita da coleta no cloud foi às 16:32Z (`versao_importacao_agenda`), antes da troca. A pausa do projeto ainda não aconteceu (D4: 14 dias)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Review Focus 1–5                            | **PASS** (5 por inferência) | Detalhes abaixo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Review Focus

1. **Conta da Rede sem curadoria lendo o Farol.** Testei pelo SQL como `authenticated` com sub aleatório
   (`auth-sem-curadoria.sql`, `begin read only`). `events`, `job_runs`, `sources`, `spaces`, `exports` e a view
   `vinculos_institucionais` (security_invoker) devolvem 0 linhas. `users`, `connectors`, `export_items`,
   `login_tokens` e `event_space_candidates` dão `permission denied`, e `private.*` dá `permission denied for schema`.
   `avisos_publicos` (1) e `instancias_oficiais` (3) mostram só o que `anon` também vê (as políticas pedem
   `ativo/ativa OR current_curator()`). Pelo PostgREST com a anon: tabelas privadas 42501, `Accept-Profile: private`
   406 PGRST106, `rpc/current_curator` e `rpc/curar_evento` 401 `permission denied for function`. Não consegui
   um JWT `authenticated` real sem a chave de assinatura, por isso o caminho autenticado pelo PostgREST está
   coberto pelo teste de papel no SQL e pelo pgTAP 025 da CI. **PASS.**
2. **Cadastro e login da Rede.** Diferenças nas envs do Coolify entre o acervo de 20:28 e agora: só
   `ADDITIONAL_REDIRECT_URLS` (+`https://painel.farol.app.br/**`, e as duas URLs da Rede ficaram),
   `FAROL_SYNC_MANUAL` e o gancho de senha. `GOTRUE_SITE_URL`, telefone ligado, e-mail desligado, cadastro
   aberto e captcha turnstile continuam como antes. `/auth/v1/health` 200 (v2.197.0); rede.soberania.digital
   `/app` e `/entrar` 200. O gancho de senha muda o comportamento da Rede de propósito: fecha celular+senha em
   conta sem TOTP, conforme `soberania-digital/planejamento/piloto/login-senha/README.md`. O login da Rede é por
   código, não há AMR `password` em `auth.mfa_amr_claims`, e as 12 sessões são aal1. Não fiz um login real,
   porque mandaria SMS. **PASS**, sem o e2e de login.
3. **Sequências.** `sequencias.sql` devolve "nenhuma" no base. A coleta inseriu o id 2916, acima do maior id do cloud (2631),
   sem colidir. **PASS.**
4. **Função com `VERIFY_JWT=false`.** Sem token 401, anon 403, JWT forjado com `role=authenticated` 403. Pelo
   código, `autorizar` chama `rpc/current_curator` com o token da pessoa e só aceita um inteiro, e o item 1
   mostra que ele é NULL para não curador. A função no servidor é igual à da main, tirando os 3 caminhos de
   import (`../../../workers/coleta/src/` → `./coleta/`), e os 6 arquivos copiados batem por sha256 com
   `workers/coleta/src`. **PASS.**
5. **Redeploy desfazendo o envoy.** O `lds.template.yaml` no disco tem o ALLOW, e a cópia `.antes-mcp-…` fica ao
   lado. O compose do Coolify não traz o conteúdo do arquivo: ele fica em `local_file_volumes` (id 306), cifrado, com
   106496 caracteres. Esse é exatamente o tamanho do `encryptString` do Laravel para os 59803 bytes do arquivo
   original com DENY; para a versão com ALLOW (59440 bytes) daria 105872. Um redeploy, portanto, grava de volta o
   DENY e o MCP fecha, sem abrir para fora. **PASS por inferência** (não decifrei nem fiz redeploy). A parte "com a
   mudança anotada no serviço" não está feita: `description` do serviço e do `supabase-envoy` estão `null`, e a
   única anotação é o comentário dentro do arquivo (achado B3).

## Achados (por gravidade)

### Média

- **A1. O backup mais recente não tem o vínculo do curador.** `ultimo.dump` é das 23:49Z: tem as linhas do Farol
  (299 eventos, 509 datas, 1 users), mas `private.curator_identities` = 0 e falta o evento 9. A primeira execução
  agendada é às 05:40Z de 30/12, e até lá uma restauração perderia o vínculo do curador e a coleta pós-troca.
  O critério do plano ("o primeiro backup agendado aparece") só pode ser conferido depois desse horário.
- **A2. A cópia fora da OVH não está ativa.** O PR gitops #7 está OPEN. Até o merge, o único backup do base (Rede + Farol) fica
  no mesmo disco do servidor (`/data/backups/base-mutirao`, `/dev/md3`).
- **A3. O cliente `painel-farol` continua vivo no Dex com o callback do cloud.**
  `gitops: clusters/production/applications/dex-id/values.yaml:124-130` (comentário + `redirectURIs:
  https://gdmfmgatgpabktnevhnz.supabase.co/auth/v1/callback`), `values.yaml:192` (`secretKeyRef … painel-farol-client-secret`)
  e `dex-id/secret.yaml:8`. O plano aposenta esse cliente com D1=(a); hoje ele ainda emite tokens para um
  projeto que vai ser pausado.

### Baixa

- **B1. ADR-0015 está desatualizado.** `docs/adr/0015-farol-no-kit-soberano.md:29` ("O painel entra por código no
  Supabase do próprio Farol, que é um projeto separado do base.mutirao.org.br"), `:41` (P4: "O código por e-mail
  continua como reserva"), `:53` (login pela Conta da Rede "ainda não foi testado", entre OIDC próprio e Dex) e
  `:26`. Não há ADR nem adendo que registre D1=(a), o SMS no base e o fim do e-mail.
- **B2. Docs e configuração ainda apontam o cloud como o Supabase do Farol.**
  - `docs/checklists/publicar-web.md:12,22,26,70,84,96` (URL `https://gdmfmgatgpabktnevhnz.supabase.co`, `db push --remote` no farol-dev).
  - `AGENTS.md:75` e `supabase/CLAUDE.md:7` ("projeto único `farol-dev`").
  - `.mcp.json` (`supabase-dev` → `mcp.supabase.com/mcp?project_ref=${SUPABASE_DEV_PROJECT_REF}`) e `scripts/bootstrap-claude.sh:51`.
  - `docs/ROADMAP.md:105,155` e `docs/PLANO-APP-MOBILE.md:98` (histórico, mas falam no presente).
  - `scripts/web/web-lib.ts:87-90`: avisa "não é *.supabase.co: confirme que é o projeto hospedado" para o
    base. É só aviso; os comentários de uso em `scripts/web/publicar.ts:8` e `verificar-supabase.ts:3` ainda
    mostram `https://<ref>.supabase.co`.
  - `gitops: clusters/production/applications/farol-coleta/README.md:11-14` ensina a criar a chave "no painel
    do Supabase (projeto `gdmfmgatgpabktnevhnz`)" e cita o texto provisório do Secret.
- **B3. Mudança fora do Coolify sem nota no serviço.** O ALLOW do `/mcp` existe só no disco
  (`volumes/api/envoy/lds.template.yaml:669-…`, com backup `.antes-mcp-20261229T225248`); `description` do serviço
  e do envoy é `null`. Quem fizer redeploy pelo painel não vai saber que o MCP fecha, nem que precisa repetir o script.
- **B4. A função de borda é implantada à mão.** `volumes/functions/instancias-oficiais` é cópia vendorizada, e
  nenhum workflow a atualiza. Uma mudança em `workers/coleta/src/{catalogo,instancias,mapaCultural,…}.ts` ou no
  `index.ts` não chega ao base sozinha (hoje está em dia: sha256 iguais).
- **B5. O MCP do Studio no Hermes não exige aprovação.** A configuração do Hermes na máquina do Lucas (`mcp_servers.supabase_base`) inclui `execute_sql` e
  `query_logs` sem nenhum campo de aprovação visível, e o servidor roda como superusuário. O plano falava em
  "aprovação manual"; `apply_migration` ficou de fora, como planejado.
- **B6. A agenda da Rede mostra uma data de sincronização velha.** A página diz "sincronizada … em 13 de dez.,
  21:47", porque `agenda_atualizada_em()` sem fonte pega o `min` de todas as instâncias ativas (rede-das-artes,
  parada desde 14/12 pelo 403). O comportamento é anterior à migração, mas engana na agenda que agora mostra o mapas-tec-br de 29/12.

### Informativo

- I1. O evento da Rede no ar é `[TESTE] 3º Encontro da Rede pela Soberania Digital`, e a agenda pública mostra
  "[TESTE]".
- I2. O CORS do base devolve qualquer Origin (`https://evil.example` também recebe `access-control-allow-origin`).
  É o padrão do envoy/PostgREST, e o critério só pedia que as duas origens fossem aceitas.
- I3. Os advisors de segurança mostram 4 RPCs `security definer` executáveis por `anon`
  (`agenda_atualizada_em`, `registrar_avaliacao_evento`, `registrar_busca_vazia`, `registrar_evento_uso`) e 13 por
  `authenticated`, todas com a ACL igual à do cloud. `pg_trgm`/`unaccent` em `public` vêm de antes.
- I4. `conta_senha_so_com_totp` tem EXECUTE para `service_role` além de `supabase_auth_admin`. Não vaza nada
  (só devolve continue/reject), mas o Auth não precisa disso.
- I5. O painel cai na sitekey de teste `1x00000000000000000000AA` quando `VITE_TURNSTILE_SITEKEY` falta no build.
  Nesse caso falha fechado (o base recusa o token), e o bundle atual usa a real.
- I6. O relatório M9 do plano deveria ir para `docs/relatorios/`. Na hora do portão ele ficou fora do
  repositório, como pedido; esta cópia fecha o achado.
- I7. `novo.soberania.digital/entrar` responde 404. Não comparei com antes da troca e o site não é do Farol; fica só registrado.

## Comandos principais (resumo)

- M1: `curl -X POST https://base.mutirao.org.br{/mcp,/api/mcp,…}` (JSON-RPC initialize) → 403; o mesmo em `http://127.0.0.1:58321/mcp` → `serverInfo`.
- M2: `ssh … cat /etc/cron.d/backup-base-mutirao; sha256sum …; cat ultimo.dump | docker exec -i supabase-db-… pg_restore --list`; `pg_restore --data-only -t <tab> -f - | wc` para contar linhas; `journalctl -t backup-base-mutirao`; `authorized_keys` com a chave redigida; `grep -rn backup-pull /etc/sudoers.d`.
- M3: `diff` entre `select version from supabase_migrations.schema_migrations` e `git ls-tree origin/main supabase/migrations`; `gh run view 52638432834 --log`; `auth-sem-curadoria.sql`; `acl-tab.sql` (relacl, políticas, nspacl, defacl, md5 de `pg_get_functiondef`) nos dois lados + `diff`; `acl-funcoes.sql` + `diff`; `curl` na função; MCP `tools/call get_advisors` (security/performance).
- M4: download do bundle do painel e busca pela sitekey e pelo script; `GET /accounts/…/challenges/widgets`; `POST /auth/v1/otp {"phone":"+5500000000000","create_user":false}`; `docker inspect supabase-auth-…` com allow-list de nomes; `select conta_senha_so_com_totp(...)`; join `curator_identities` × `auth.users` × `public.users`, só com booleanos na saída.
- M6: `comparar.sql` e `sequencias.sql` nos dois lados; multiconjunto de `md5(x::text)` por tabela.
- M7: varredura de bundles (Python); `kubectl -n farol get deploy,cronjob`; `kubectl logs job/farol-coleta-manual-2055`; preflight `OPTIONS` com Origin; `gh variable list [--env coleta]`, `gh secret list --env coleta`; `gh run list --workflow coleta.yml`; navegador em agenda.soberania.digital/agenda.
- M8: `psql` direto (sem PGOPTIONS) → `current_setting('default_transaction_read_only')` + `pg_db_role_setting`.

## Correções depois do portão

Feitas em 29/12/2026, depois do veredito, em branches próprias (sem rodar o portão de novo):

- **B1:** [ADR-0016](../adr/0016-farol-no-base-mutirao.md) registra D1 a D4 e os riscos aceitos; o ADR-0015 ganhou a
  linha "Parcialmente substituído pelo ADR-0016 (P3, P4)".
- **B2 (Farol):** `docs/checklists/publicar-web.md`, `AGENTS.md`, `supabase/CLAUDE.md`, `CLAUDE.md`, `.mcp.json`,
  `scripts/bootstrap-claude.sh`, `docs/ROADMAP.md`, `docs/PLANO-APP-MOBILE.md` e os comentários de uso de
  `scripts/web/` apontam para o base ou ganharam nota histórica. `scripts/web/web-lib.ts` aceita
  `https://base.mutirao.org.br` sem aviso. O MCP `supabase-dev` (cloud) saiu do `.mcp.json`; entrou
  `supabase-base`, pelo túnel `127.0.0.1:58321/mcp?read_only=true`.
- **B4:** `scripts/funcoes/publicar-base.sh` monta a cópia vendorizada da função, roda o `deno check` e só envia
  ao servidor com `--aplicar` (ver `deploy/README.md`). Continua manual: nenhum workflow publica a função.
- **A3 e B2 (GitOps):** branch `bot/dex-aposentar-painel-farol` do `gitops-caicara-dev` tira o cliente
  `painel-farol` do Dex e reescreve a troca de chave em `farol-coleta/README.md`. Só vale depois do merge e do
  reconcile do Flux.
- Sem mudança aqui: A1 depende do primeiro backup agendado (05:40 UTC de 30/12); o PR de backup do A2 (gitops #7)
  já entrou na `main` do GitOps; B3, B5 e B6 ficam em aberto.
  Sobre B5: o MCP do Studio aceita `?read_only=true` (sem `apply_migration`, com `execute_sql` só de leitura,
  conferido por `tools/list` pelo túnel); a configuração do Hermes ainda usa a URL sem esse parâmetro.
