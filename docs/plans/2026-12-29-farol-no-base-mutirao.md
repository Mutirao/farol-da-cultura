# Plano: Farol do Supabase cloud para o base.mutirao.org.br

**Status:** aceito pelo Lucas em 29/12/2026, com D1 = (a). M3 e M4 estão no PR que traz este arquivo.

## Objetivo

Levar o banco, a autenticação dos curadores e a função de borda do Farol do projeto cloud
`gdmfmgatgpabktnevhnz` para o Supabase próprio `base.mutirao.org.br`, que já serve a Conta da Rede,
e desligar o cloud depois de um período de reserva.

**Para além do pedido:** os dados do Farol passam a ficar em infraestrutura da Mutirão, e curadoria
e Conta da Rede passam a usar a mesma base de contas. O plano mira esse resultado, por isso inclui
backup, auditoria de acesso e reserva para voltar atrás.

**Fora do escopo:** o app nativo, que ainda não está nas lojas (só a web usa a URL); o `farol`
legado (`raspagem-farol`, Postgres do cluster); e mudar o schema `public` do Farol para outro.

## Fatos medidos em 29/12/2026

|                 | cloud `gdmfmgatgpabktnevhnz`                                              | `base.mutirao.org.br`                                                                          |
| --------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Postgres        | 17.11                                                                     | 17.11 (`supabase/postgres:17.11.0.019`)                                                        |
| Tamanho         | 13 MB                                                                     | 12 MB                                                                                          |
| Schemas do app  | `public`, `private`, `jsonld`                                             | `public` vazio                                                                                 |
| Migrações       | 26, até `20261229000100`                                                  | nenhuma (sem `supabase_migrations`)                                                            |
| Dados           | 283 eventos, 489 datas, 70 espaços, 3 instâncias, 2 organizações, 1 aviso | —                                                                                              |
| `auth.users`    | 1 (o curador, por e-mail)                                                 | 6 da Rede (telefone 2, e-mail 6)                                                               |
| Login           | e-mail com código; `custom:conta-rede` em preparo                         | **e-mail desligado** (`GOTRUE_EXTERNAL_EMAIL_ENABLED=false`), telefone ligado, cadastro aberto |
| Função de borda | `instancias-oficiais`                                                     | contêiner `edge-runtime` 1.78.1 com `main` e `hello`; `VERIFY_JWT=false`                       |
| Backup          | gerenciado pelo cloud                                                     | **nenhum encontrado** em `/data/coolify/backups` para este serviço                             |
| MCP             | —                                                                         | fechado no envoy (RBAC DENY em `/mcp`), envoy `10.0.18.10:8000`, gateway `10.0.18.1`           |

Outros pontos que pesam no plano:

- O cloud é usado nas variáveis do repo `EXPO_PUBLIC_SUPABASE_URL`, `VITE_SUPABASE_URL` e nas chaves
  publicáveis; no segredo `SUPABASE_SECRET_KEY` do ambiente `coleta`; e no Secret do CronJob
  `farol-coleta`, que ainda tem o valor provisório.
- O PostgREST do base expõe `public,graphql_public`, e o Farol só precisa do `public`.
- As políticas do Farol para `authenticated` passam por `current_curator()`. Com a base de contas
  compartilhada, qualquer conta da Rede é `authenticated`, e essa trava passa a ser a única barreira.
- O servidor OVH tem 64 GB de RAM, 53 GB livres e 1,3 TB de disco livre.

## Decisões pedidas antes de começar

- **D1. Login do painel.** Recomendo a opção (a): o curador entra no painel com a mesma conta da
  Rede, por código SMS no telefone, como na Rede, e o salto OIDC pelo Dex sai. As outras opções:
  (b) ligar o login por e-mail no base, o que também abre cadastro por e-mail na Rede; (c) manter
  `custom:conta-rede` pelo Dex, que daria a volta no mesmo Supabase.
- **D2. Dados.** Recomendo copiar os dados do cloud com `pg_dump --data-only`, porque a curadoria e
  o aviso não voltam pela coleta. A alternativa é recoletar do zero.
- **D3. Backup.** Recomendo um backup diário do banco do base, usando o agendamento do Coolify, com
  cópia fora da OVH. O destino é escolha do Lucas.
- **D4. Reserva.** Recomendo manter o cloud parado e só de leitura por 14 dias depois da troca, e
  só então pausar o projeto.

## Tarefas

| id  | depende de        | escreve em                                                                                                                                         | o que faz                                                                                                                                                                                                                                                                 | como confere                                                                                                                                                                                                        |
| --- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | —                 | servidor OVH: `volumes/api/envoy/lds.template.yaml`; `~/.hermes/config.yaml` (`mcp_servers.supabase-base`)                                         | Libera `/mcp` só para o gateway `10.0.18.1`, reinicia o envoy (o login da Rede cai por alguns segundos), abre o túnel `ssh -L 8080:10.0.18.10:8000` e registra o MCP no Hermes, com aprovação manual                                                                      | O `initialize` por `curl localhost:8080/mcp` devolve `serverInfo`; `https://base.mutirao.org.br/mcp` de fora continua 403; `rede.soberania.digital` responde 200                                                    |
| M2  | —                 | servidor OVH (backup); scratch                                                                                                                     | Faz um `pg_dump -Fc` completo do base (Rede incluída) antes de qualquer migração e agenda o backup de D3                                                                                                                                                                  | `pg_restore --list` lê o arquivo; o primeiro backup agendado aparece no Coolify                                                                                                                                     |
| M3  | —                 | `supabase/tests/025_conta_compartilhada.sql`, `scripts/provisionar-curador.ts` e o teste dele                                                      | Teste pgTAP: uma conta `authenticated` sem linha de curador não lê nem escreve nada do Farol (tabelas, RPCs e `private`). Ajusta o provisionamento à base compartilhada: vincula uma conta da Rede já confirmada, por telefone ou e-mail, e nunca cria uma conta paralela | `pnpm exec supabase test db` verde; teste do script verde                                                                                                                                                           |
| M4  | M3                | `apps/painel/src/LoginPage.tsx`, `authProvider.ts`, `auth/contaRede.ts`, `supabase/config.toml`, `scripts/e2e/painel-login-kit.ts`, docs do painel | Login do painel conforme D1                                                                                                                                                                                                                                               | `node scripts/e2e/painel-login-kit.ts` com os casos novos verde; testes do painel verdes                                                                                                                            |
| M5  | M1, M2, M3        | banco do base (por túnel); `volumes/functions/instancias-oficiais`; variáveis do Coolify (`GOTRUE_URI_ALLOW_LIST`, `FAROL_SYNC_MANUAL`)            | Ensaio com `supabase db push --dry-run` pelo túnel até o Postgres, depois as 26 migrações. Copia a função de borda e acrescenta `farol.app.br` à lista de redirecionamento (o auth reinicia)                                                                              | `supabase_migrations` com 26 versões; pgTAP do repositório rodado contra o base pelo túnel; a função sem token devolve 403 `curador_necessario`; login e cadastro em `rede.soberania.digital` continuam funcionando |
| M6  | M5 + D2           | banco do base                                                                                                                                      | Copia `public`, `private` e `jsonld` do cloud, sem contas nem `curator_identities`; acerta as sequências; recria o curador pelo script de M3                                                                                                                              | Contagens iguais às do cloud; md5 de `agenda_eventos_jsonld`, `agenda_espacos_jsonld` e `agenda_categorias_jsonld` igual nos dois; um evento novo inserido pela coleta não colide de id                             |
| M7  | M4, M6, Farol #22 | variáveis e segredos do repo e do ambiente `coleta`; Secret SOPS `farol-coleta`; tags no GitOps (`farol-web`, `agenda-rede`, `farol-coleta`)       | A troca: aponta as variáveis para o base, gera as imagens de novo e atualiza as tags                                                                                                                                                                                      | Os bundles de `farol.app.br` e `agenda.soberania.digital` trazem `base.mutirao.org.br`; a coleta do GitHub grava no base; um Job manual do CronJob traz o evento 9; `agenda.soberania.digital` mostra 1 evento      |
| M8  | M7 + D4           | painel do cloud (Lucas)                                                                                                                            | Congela o cloud e pausa o projeto depois da reserva                                                                                                                                                                                                                       | O cloud não recebe escrita nova depois da troca (`max(atualizado_em)`); a pausa fica registrada                                                                                                                     |
| M9  | todas             | relatório em `docs/relatorios/`                                                                                                                    | Portão final, com verificação independente feita por outro agente (inclui a antiga T8)                                                                                                                                                                                    | Todas as verificações acima repetidas por quem não fez o trabalho; achados viram tarefa de correção e o portão roda de novo (no máximo 2 rodadas)                                                                   |

Ficam aposentados se D1=(a): o cliente `painel-farol` no Dex, o provedor `custom:conta-rede` e a
necessidade do token `sbp_` do cloud.

## Review Focus

1. Conta da Rede sem curadoria lendo dados privados do Farol pelo PostgREST. Esperado: nada. Teste em M3.
2. Cadastro e login da Rede depois de mudar a lista de redirecionamento e o login do painel.
   Esperado: iguais aos de antes. Teste em M5.
3. Sequências depois da cópia só de dados. Esperado: o próximo `insert` não colide. Teste em M6.
4. Função de borda com `VERIFY_JWT=false`. Esperado: recusa chamada anônima e de não curador. Teste em M5.
5. Redeploy do serviço no Coolify desfazendo a mudança do envoy. Esperado: o MCP fecha, sem abrir
   para fora. Conferir em M1, com a mudança anotada no serviço.

## Riscos

- **Raio de dano compartilhado:** carga ou erro do Farol passam a afetar o login da Rede, e o
  inverso também. As reinicializações do auth e do envoy derrubam os dois por alguns segundos.
- **Sem recuperação a um ponto no tempo:** a volta depende do backup de M2/D3 e do cloud parado de D4.
- **O MCP do Studio roda como superusuário:** usar para leitura e diagnóstico; mudança de schema só
  por migração do repositório.
- **Servidor único na OVH:** é o mesmo de `rede.mapas.tec.br` e de outros serviços do Coolify.

## Próximo passo depois do aceite

Executar como grafo (`dag-ulw`). M1, M2 e M3 rodam em paralelo; M4 a M7 seguem em ordem; M9 é o portão.
