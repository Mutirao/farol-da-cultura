# ADR-0016: Farol no Supabase próprio `base.mutirao.org.br`

- **Status:** Aceito. Lucas aceitou o plano em 29/12/2026, com D1 = (a), D2, D3 e D4 como recomendados. A migração terminou em 29/12/2026 e passou no portão M9. Substitui as propostas P3 e P4 do [ADR-0015](0015-farol-no-kit-soberano.md); o resto do ADR-0015 continua valendo.
- **Data:** 2026-12-29
- **Decisores:** Lucas
- **Requisitos:** plano [Farol do Supabase cloud para o `base.mutirao.org.br`](../plans/2026-12-29-farol-no-base-mutirao.md) (tarefas M1 a M9)
- **Referências:** [ADR-0015](0015-farol-no-kit-soberano.md); [relatório M9](../relatorios/2026-12-29-m9-migracao-base-mutirao.md); [sondagem do login pelo kit](../relatorios/2026-12-24-sondagem-login-kit.md) e [cliente `painel-farol` no Dex](../relatorios/2026-12-24-dex-cliente-painel-farol.md), ambos superados por este ADR.

## Contexto

Até 29/12/2026, o banco, a autenticação dos curadores e a função de borda `instancias-oficiais` do Farol
ficavam num projeto do Supabase cloud (`farol-dev`, plano Free, `sa-east-1`). O ADR-0015 tinha decidido
manter esse Supabase separado do `base.mutirao.org.br` do kit (P3) e levar o painel à Conta da Rede por um
provedor OIDC próprio que passava pelo Dex, com o código por e-mail como reserva (P4).

Fatos medidos em 29/12/2026 (detalhes no plano):

- O cloud tinha 13 MB, 26 migrações e um único usuário (o curador, por e-mail). O plano Free pausa o
  projeto depois de cerca de 7 dias sem uso, e os dados do Farol ficavam fora da infraestrutura da Mutirão.
- O `base.mutirao.org.br` já servia a Conta da Rede: Postgres 17.11, como o cloud; login por telefone com
  código SMS e Turnstile; login por e-mail desligado.
- O caminho OIDC `custom:conta-rede` pelo Dex dava a volta no próprio `base.mutirao.org.br`: painel → Auth
  do cloud → Dex → Auth do base → Dex → Auth do cloud.

## Decisão

O Farol passa a usar o Supabase próprio `base.mutirao.org.br`, o mesmo da Conta da Rede.

| #   | Decisão                                                                                                                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | O painel entra com a mesma conta da Rede, por código SMS no telefone, com o Turnstile do widget `conta-da-rede`. O curador é uma conta da Rede vinculada a `public.users` por `private.curator_identities` (`scripts/provisionar-curador.ts`). O provedor `custom:conta-rede` e o cliente `painel-farol` do Dex saem. |
| D2  | Os dados de `public`, `private` e `jsonld` foram copiados do cloud (`pg_dump --data-only`), sem contas e sem `curator_identities`, que foi recriada para a conta da Rede. As sequências foram acertadas.                                                                                                              |
| D3  | Backup diário do banco inteiro do base (Rede e Farol): no servidor da OVH às 05:40 UTC (`/etc/cron.d/backup-base-mutirao`) e uma cópia fora da OVH, no k3s, pelo CronJob `backup-base-mutirao` às 06:30 UTC.                                                                                                          |
| D4  | O cloud fica em somente leitura (`default_transaction_read_only=on`) até 12/01/2027 como reserva para voltar atrás. Depois o Lucas pausa o projeto.                                                                                                                                                                   |

Como ficou cada peça:

- **Schema:** as migrações de `supabase/migrations` vão para o base com `supabase db push --db-url` por um
  túnel SSH até o Postgres. Não há `supabase link` nem projeto ligado.
- **Função de borda:** `instancias-oficiais` roda no `edge-runtime` do serviço Supabase do Coolify, numa cópia
  com o código de `workers/coleta/src` dentro da pasta (`scripts/funcoes/publicar-base.sh`).
- **MCP:** o MCP do Studio do base fica fechado no envoy para fora e aberto só para o gateway Docker
  `10.0.18.1`, alcançado por túnel SSH (`127.0.0.1:58321/mcp`). A liberação é uma edição em disco de
  `volumes/api/envoy/lds.template.yaml`: um redeploy pelo Coolify a desfaz e fecha o MCP de novo.
- **Variáveis:** `EXPO_PUBLIC_SUPABASE_URL`, `VITE_SUPABASE_URL` e `SUPABASE_URL` (ambiente `coleta`) apontam
  para `https://base.mutirao.org.br`; o `SUPABASE_SECRET_KEY` do ambiente `coleta` e o Secret do CronJob
  `farol-coleta` usam o `service_role` do base.

## O que muda em relação ao ADR-0015

- **P3 (Supabase próprio, separado do `base.mutirao.org.br`):** substituída. O Farol continua num Supabase
  próprio, agora o da Mutirão, mas no mesmo banco e na mesma base de contas da Rede. O Farol segue
  controlador dos próprios dados, que ficam nos schemas `public`, `private` e `jsonld`. A alternativa
  "Mover os dados para o `base.mutirao.org.br`", recusada no ADR-0015, passou a ser a decisão.
- **P4 (painel pela Conta da Rede via Dex, com código por e-mail como reserva):** substituída. O painel entra
  direto no Auth do base, por SMS, com a conta da Rede. Não há mais salto pelo Dex nem código por e-mail:
  o login por e-mail continua desligado no base, porque ligá-lo abriria cadastro por e-mail na Rede.
- P1, P2, P5 e P6 não mudam.

## Consequências

- Os dados do Farol ficam na infraestrutura da Mutirão, sem a pausa do plano Free e sem a dependência do
  token `sbp_` do cloud.
- Curadoria e Rede usam a mesma base de contas: toda conta da Rede é `authenticated` no Farol, e
  `current_curator()` passa a ser a única barreira entre ela e a curadoria. O teste pgTAP
  `supabase/tests/025_conta_compartilhada.sql` fixa isso.
- Publicar a função de borda passa a ser um passo à parte (`scripts/funcoes/publicar-base.sh --aplicar`), e
  nenhum workflow o faz sozinho.

### Riscos aceitos

- **Raio de dano compartilhado:** carga ou erro do Farol afetam o login da Rede, e o inverso também. As
  reinicializações do Auth e do envoy derrubam os dois por alguns segundos.
- **Sem recuperação a um ponto no tempo (PITR):** a volta depende do backup diário de D3, que pode perder até
  um dia de escrita, e do cloud congelado de D4, que só vale até 12/01/2027.
- **O MCP do Studio roda como superusuário:** serve para leitura e diagnóstico, de preferência com
  `?read_only=true`, que tira `apply_migration` e prende `execute_sql` à leitura. Mudança de schema só por
  migração do repositório.
- **Servidor único na OVH:** o mesmo de outros serviços do Coolify.

## Alternativas consideradas

- **(b) Ligar o login por e-mail no base:** recusada. Abriria cadastro por e-mail também na Rede.
- **(c) Manter `custom:conta-rede` pelo Dex:** recusada. Daria a volta no mesmo Supabase e manteria um cliente
  OIDC a mais para proteger.
- **Recoletar os dados do zero em vez de copiar:** recusada. A curadoria e o aviso não voltam pela coleta.
- **Ficar no cloud (ADR-0015, P3):** recusada. O plano Free pausa e os dados ficam fora da Mutirão.
