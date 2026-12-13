# Plano — mapas.tec.br: sincronização, fila de scrapers e agenda de destaque

**Status:** Vigente (2026-12-12). Detalha a **F5** e a **F4** do [plano de fontes oficiais](2026-12-12-plano-fontes-oficiais-e-procedencia.md) para a terceira fonte do [ADR-0010](../adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md) — a única em que o Farol opera a instância (`RedeMapas/mapas` no cluster `lpirola/gitops-caicara-dev`) — e registra a **agenda de destaque por fonte** como moeda de troca com parceiros institucionais.

## 1. Verificado em 2026-12-12 ~23h (GET anônimo, sem escrita)

**Instância viva** (`mapas.tec.br`; desta máquina só respondeu forçando IPv4 — `curl -4`; o Node da coleta usa Happy Eyeballs, não depende disso):

| Ponto       | Observado                                                                                                                                         | Consequência                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| API e saúde | `/api/site/version` = `develop`; `/health.php` responde `status: pass` com banco OK (o problema §3.5 do runbook foi tratado)                      | Contrato igual ao do Ceará (Mapas v7).                                                    |
| Conteúdo    | 1 evento ("Festa Hacker", dono 237), **sem ocorrência** (`findOccurrences` vazio), 1 espaço sem município/UF, 1 selo ("Selo Mapas"), ~359 agentes | A agenda da instância está vazia; a fonte nasce para receber a fila.                      |
| Subsite     | `funarte.mapas.tec.br` (id 1) **não escopa a API**: o evento da base aparece pelo subdomínio com `subsite: null`                                  | No catálogo o Farol usa `api_url = https://mapas.tec.br` sem `subsite_id` (como já está). |
| Contrato v7 | `space:@select` aceita `En_Estado`; ocorrências aceitam `seals` no `@select` (provado no Ceará; mesmo controlador)                                | O worker atual já lê essa fonte sem mudança de parser.                                    |

**Cluster (`gitops-caicara-dev/clusters/production/applications/mapas`):** HelmRelease do chart `RedeMapas/mapas`; imagem **`v7.7.23-rc.1`** (build de abril — o ingestor do fork **não** está em produção, coerente com a decisão A do ADR-0010); CNPG PostGIS 16, 1 instância, `local-path` 20Gi, **sem `backup` no `postgres-cluster.yaml`**; `frontend.enabled: false`; ingress por Cloudflare Tunnel; longhorn e cloudnative-pg instalados na infra; 1 referência de segredo nos values (não lida).

**Escrita no fork (lida no código, não testada ao vivo):**

- `config/middlewares.php` registra `Apps\Middleware\JWTAuthMiddleware` **globalmente**: qualquer pedido com `Authorization: Bearer <JWT>` autentica como o usuário do `UserApp` (payload `{pk, tm}`, HS256 com a `privateKey` do app; chaves geradas no painel "Meus aplicativos" e a privada só o dono vê — `ApiQuery(UserApp)` trava `user = EQ(@me)`).
- `POST /event/index` (EntityController `POST_index`) cria entidade com os campos do corpo, incluindo `status: 0` = **rascunho**; responde JSON com o registro criado (inclui `id`). Rascunho (`status ≤ 0`) não aparece em `find` nem em `findOccurrences` (filtro `status > 0`).
- `POST /eventOccurrence/` cria ocorrência com `eventId`, `spaceId`, `price` e `rule` — **o espaço é obrigatório na prática**: sem ocorrência o evento nunca entra em `findOccurrences`, logo nunca chega ao Farol.
- Selos: `seals` já chega na leitura; a relação de selo é escrita padrão de entidade no Mapas.

## 2. Agenda de destaque por fonte (a moeda de troca)

**Ideia aprovada em sessão:** cada parceiro institucional ganha vitrine garantida no Farol — e controla o que entra nela aplicando um **selo de destaque dentro do próprio Mapa**. Nenhum trabalho editorial no Farol: quem destaca é o parceiro, na instância dele.

```text
Parceiro aplica "Destaque <Parceiro>" no evento (no Mapa dele)
  → sincronização lê seals das ocorrências
  → eventos.destaque = true (e a procedência já diz de quem é)
  → app: seção "Destaques" por parceiro + filtro na Agenda
```

- **No Ceará, os selos já existem:** "Destaque Farol da Cultura" (id 35, 9 eventos na janela atual) e "Destaque Cultura.CE" (id 13). No mapas.tec.br cria-se um selo por parceiro de scraper.
- **Modelo:** nova coluna `eventos.destaque boolean not null default false`; o worker lê `seals` (já pedidos no `@select` do Ceará; conferir no `rede-das-artes`) e marca quando o nome do selo casa com a regra da instância — `Regra.seloDestaque` ao lado das regras de procedência. A re-importação apaga o destaque quando o parceiro remove o selo (mesmo caminho do `on conflict … distinct from` da procedência).
- **No app:** o rótulo do parceiro vem da procedência (`procedencia_nome`), então a seção de destaque pode ser um carrossel por parceiro ("Destaques da Secult", "Destaques da Funarte") e um chip de filtro "Destaques" na Agenda. Sem destaque, a seção não aparece.
- **Contrato com o parceiro (texto para negociação):** o Farol garante a vitrine; o parceiro mantém o selo aplicado (e o evento publicado) na instância oficial; o Farol não edita, não promove e não remove nada à mão; o destaque some quando o selo sai.
- **Limites honestos:** o Farol confia no selo aplicado por quem tiver permissão para isso na instância — é a mesma confiança da sincronização; sem selo de destaque configurado para a instância, nada é destacado (CE começa com os dois selos acima; Funarte fica sem, até a Funarte escolher um selo).

## 3. Fatias

| Fatia                                  | O quê                                                                                                                                                                                                                                                                                                                                                                                           | Onde                           | Estado                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------- |
| **T0 — parceiro saudável**             | Backup real (`backup:`/`ScheduledBackup` do CNPG para longhorn ou S3/B2), monitoração de `/health.php` (GET), e-mail (Resend) aplicado e 9 jobs destravados, redeploy de imagem atual (traz o fix do "Ver edital" e o cron de assets)                                                                                                                                                           | `gitops-caicara-dev` + kubectl | pendente (humano; o runbook de 09/12 tem a sequência) |
| **T1 — contrato da fila**              | 1 usuário + 1 agente por scraper (ex.: `sympla-bot`), "Meus aplicativos" → `UserApp` (chaves no GitHub Environment, nunca em repo); 1 selo por scraper; smoke com JWT: criar rastunho de teste (`POST /event/index`, `status: 0`), criar ocorrência no espaço de teste, conferir que **não** aparece em `findOccurrences`, publicar, conferir que aparece, apagar                               | mapas.tec.br                   | pendente                                              |
| **T2 — destaque no banco e no worker** | `eventos.destaque`, `private.importar_agenda` recriada (mesmo método da procedência), `seals` no `@select` de todas as instâncias, `seloDestaque` nas regras por instância, contagem na prévia do painel                                                                                                                                                                                        | farol-da-cultura               | pendente                                              |
| **T3 — destaque no app**               | `destaque` no schema (`.catch`), seção por parceiro na home, chip "Destaques" na Agenda                                                                                                                                                                                                                                                                                                         | `apps/app`                     | pendente                                              |
| **T4 — fila no worker Sympla**         | Cliente novo "enfileirar": `POST /event/index` (rascunho, `site` = `source_url`) + `POST /eventOccurrence/` no melhor espaço (cache de espaços do fork como referência) + **ledger no cliente** `(plataforma, id_externo) → mapas_id` para idempotência (o Mapas não tem campo de ID externo; o recibo/lease do C1.3 já é do cliente). Limites de taxa e `Retry-After` como no transporte atual | `workers/sympla`               | pendente                                              |
| **T5 — procedência do mapas-tec-br**   | Quando os agentes dos bots existirem: regras `owner → rótulo` em `procedencia.ts` (deploy do worker)                                                                                                                                                                                                                                                                                            | `workers/coleta`               | pendente                                              |
| **T6 — ativação**                      | Migração `set ativa = true where slug = 'mapas-tec-br'` **só depois** do primeiro evento publicado com ocorrência na janela (enquanto vazia, a fonte segue inativa e o `coleta.yml` a pula com exit 0 — já implementado na F1); depois, prévia no painel e ativação                                                                                                                             | farol-da-cultura               | pendente (humano)                                     |

**Ordem:** T0 e T1 em paralelo → T2+T3 (destaque, independente da fila) → T4 → T5 → T6. A fila (T4) depende de T1; a ativação (T6) depende de T4 ter publicado algo.

## 4. Verificação

- **T1:** transcrição do smoke no `docs/evidencias/` (sem chave privada); rascunho não-listado e publicado-listado.
- **T2/T3:** pgTAP novo (`017_destaque`), testes de worker e app; `pnpm supabase test db`, `pnpm e2e:esqueleto`, `pnpm turbo run typecheck test --force`, `pnpm biome ci .`.
- **T4:** fixtures/loopback do cliente (mesma política do C1.2), nenhum tráfego vivo sem `--autorizado` e decisão humana.
- **T6:** `pnpm --filter @farol/coleta importar mapas-tec-br` contra o local com a instância de teste; depois prévia no painel.

## 5. Decisões pendentes

1. **Rótulos dos bots:** nomes de usuário/agentes (`sympla-bot`?) e o texto "Publicado por" de cada um (ex.: "Sympla · via Mapas Tec"?).
2. **Destaques na estreia:** valer os selos "Destaque Farol da Cultura" e "Destaque Cultura.CE" já existentes no Ceará? Quem cria e nomeia o selo no mapas.tec.br?
3. **No app:** carrossel por parceiro na home, só o filtro na Agenda, ou os dois?
4. **Backup:** destino do dump (longhorn no cluster, S3/B2 externo?) e janela.
5. **Espaço do rascunho:** o bot cria a ocorrência já no melhor palpite de espaço (curador corrige no Mapas) ou deixa sem ocorrência para o curador escolher (mais trabalho humano, zero erro de espaço)?
