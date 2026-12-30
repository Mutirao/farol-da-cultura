# Farol no kit soberano e no base.mutirao.org.br: o que foi feito e como operar

**Data:** 23 a 30/12/2026. **Status:** em produção. Resume o trabalho de uma sessão longa feita fora
deste repositório, para que quem trabalha aqui tenha o contexto. As decisões estão no
[ADR-0015](../adr/0015-farol-no-kit-soberano.md) e no [ADR-0016](../adr/0016-farol-no-base-mutirao.md).
A prova está no [relatório M9](2026-12-29-m9-migracao-base-mutirao.md).

## Estado em 30/12/2026

| Peça                                  | Onde                                                  | Observação                                                                              |
| ------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| App web do Farol                      | `farol.app.br`                                        | imagem `farol-web`                                                                      |
| Agenda da Rede (`org=rede`)           | `agenda.soberania.digital`                            | imagem `farol-web-rede`; recorte pela procedência do subsite 2 do mapas.tec.br          |
| Painel                                | `painel.farol.app.br`                                 | entra com a Conta da Rede por código SMS, com Turnstile                                 |
| Banco, Auth e função de borda         | `base.mutirao.org.br`                                 | Supabase próprio no Coolify da OVH, o mesmo da Conta da Rede                            |
| Coleta `mapas-tec-br`                 | CronJob `farol-coleta-mapas-tec-br` no k3s, 08:27 UTC | o GitHub Actions recebe 403 do Cloudflare (Bot Fight Mode)                              |
| Coleta das outras fontes              | `.github/workflows/coleta.yml`, 08:17 UTC             | a `rede-das-artes` também recebe 403 dali                                               |
| Supabase cloud `gdmfmgatgpabktnevhnz` | —                                                     | só leitura (`default_transaction_read_only`) desde 29/12; pausar a partir de 12/01/2027 |

## Linha do tempo

1. **Kit soberano (23 a 28/12, PR #21).** App configurável por organização (`EXPO_PUBLIC_ORG`) e marca
   da Rede; recorte por organização em `public.organizacoes` (linhas `farol` e `rede`, pgTAP 021 a
   024); imagem `farol-web-rede`; critério da T2 reescrito para "mesmos arquivos e index.html igual,
   salvo nomes dos bundles". No Mapas, o subsite 2 "Rede pela Soberania Digital"
   (`soberania.mapas.tec.br`, porque `rede.mapas.tec.br` já é o WordPress da Rede Mapas) e o evento
   de teste "[TESTE] 3º Encontro…", hoje em 23/01/2027 para caber na janela de 62 dias da coleta.
2. **Coleta no cluster (29/12, PR #22).** Imagem `farol-coleta` e CronJob no GitOps, preso aos nós
   que saem pela rede de casa (`jahbless`, `blessed`).
3. **Migração para o base (29/12, PRs #23 e #24).** Plano em
   [`plans/2026-12-29-farol-no-base-mutirao.md`](../plans/2026-12-29-farol-no-base-mutirao.md), passos
   M1 a M9, com verificação independente no fim. O login OIDC `custom:conta-rede` pelo Dex e o código
   por e-mail foram aposentados (migração `20261229000300`; cliente `painel-farol` removido do Dex).

## Como operar

Os acessos ficam com o operador, fora do repositório: SSH `ubuntu@167.114.100.53`, a senha do Postgres
do base e a API do Coolify. Nada disso entra em commit.

- **Túneis SSH:** Postgres `127.0.0.1:58432 -> 10.0.18.5:5432` e envoy/MCP `127.0.0.1:58321 -> 10.0.18.10:8000`.
- **Migração:** `supabase db push --db-url postgresql://postgres:…@127.0.0.1:58432/postgres --dry-run`,
  depois sem `--dry-run`. Agentes continuam proibidos de rodar `db push` (`.claude/settings.json`).
- **Função de borda:** `scripts/funcoes/publicar-base.sh` monta e confere; `--aplicar` publica.
- **Curador novo:** a pessoa cria a Conta da Rede em `rede.soberania.digital` e confirma o telefone;
  depois `node scripts/provisionar-curador.ts --telefone +55… [--email …] --dry-run` com
  `FAROL_DATABASE_URL`, `FAROL_SUPABASE_URL` e `FAROL_SUPABASE_SERVICE_ROLE_KEY` apontando para os
  túneis. O script nunca cria conta: só vincula conta confirmada e reaproveita a linha de `public.users`.
- **MCP:** `supabase-base` em `http://127.0.0.1:58321/mcp?read_only=true`. Roda como
  `supabase_read_only_user` (transações só de leitura). Mudança de schema só por migração.
- **Backup:** `/usr/local/sbin/backup-base-mutirao` na OVH às 05:40 UTC (14 dias em
  `/data/backups/base-mutirao`) e cópia no k3s pelo CronJob `backup-base-mutirao` às 06:30 UTC
  (30 dias, PVC Longhorn; o Job roda no `jahbless`). O dump inclui a Conta da Rede.

## Armadilhas encontradas

- **Cloudflare do mapas.tec.br:** o Bot Fight Mode (plano Free) barra IP de datacenter, e nenhuma regra
  o pula. A regra "Farol: leitura da API do Mapas sem desafio" ficou criada, mas só vale se ele for desligado.
- **Auth do base:** e-mail desligado, telefone com `GOTRUE_SMS_AUTOCONFIRM=false`, CAPTCHA Turnstile
  obrigatório no pedido de código e gancho de senha `conta_senha_so_com_totp` (senha só abre sessão
  com TOTP). Front novo nesse Auth precisa do domínio no widget `conta-da-rede` e de
  `VITE_TURNSTILE_SITEKEY`; sem ela o build cai na sitekey de teste e o login falha fechado.
- **Conta compartilhada:** qualquer conta da Rede é `authenticated` no Farol. O que protege os dados
  é `current_curator()`; o pgTAP 025 guarda isso.
- **Envoy:** `/mcp` foi liberado só para o gateway Docker, editando o arquivo no servidor. Um redeploy
  do serviço no Coolify desfaz isso e o MCP volta a fechar.
- **Raio de dano:** reiniciar `supabase-auth` derruba o login da Rede e do painel por alguns segundos.
  Não há recuperação a um ponto no tempo; a volta é pelo backup diário.

## Pendências

- Pausar o projeto cloud no painel do Supabase a partir de 12/01/2027.
- A `rede-das-artes` segue com 403 no GitHub Actions, e a agenda mostra "sincronizada em 13 de dez.".
- Ícone e splash da Rede (falta arte) e termo de adesão do piloto.
