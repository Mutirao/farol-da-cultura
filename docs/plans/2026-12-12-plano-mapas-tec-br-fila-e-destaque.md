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

| Fatia                                  | O quê                                                                                                                                                                                                                                                                                                                                                                                                                    | Onde                           | Estado                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | -------------------------------------- |
| **T0 — parceiro saudável**             | Backup real (`backup:`/`ScheduledBackup` do CNPG **no longhorn** — decisão 5; **adiado**, mas exigido antes da fila em produção), monitoração de `/health.php` (GET), e-mail (Resend) aplicado e 9 jobs destravados, redeploy de imagem atual                                                                                                                                                                            | `gitops-caicara-dev` + kubectl | backup adiado; resto pendente (humano) |
| **T1 — contrato da fila**              | 1 usuário + 1 agente por scraper, "Meus aplicativos" → `UserApp` (chaves no GitHub Environment, nunca em repo); 1 selo por scraper; smoke com JWT concluído em 13/12 (rascunho não lista, publicado lista, limpeza na lixeira) e o **contrato da ocorrência** descoberto (form-urlencoded no nível raiz; JSON não é parseado) — ver [`docs/evidencias/mapas-tec-br-smoke-t1.md`](../evidencias/mapas-tec-br-smoke-t1.md) | mapas.tec.br                   | **feita**                              |
| **T2 — destaque no banco e no worker** | `eventos.destaque`, `private.importar_agenda` recriada (mesmo método da procedência), `seals` no `@select` das três instâncias, `selosDestaque` nas regras por instância, contagem na prévia do painel                                                                                                                                                                                                                   | farol-da-cultura               | **feita** (pgTAP `017`, 443 testes)    |
| **T3 — destaque no app**               | `destaque` no schema (`.catch`), grupo "Destaque" na folha e chip na Agenda (decisão 3: sem home)                                                                                                                                                                                                                                                                                                                        | `apps/app`                     | **feita**                              |
| **T4 — fila no worker Sympla**         | Cliente novo "enfileirar": `POST /event/index` (rascunho, `site` = `source_url`) + `POST /eventOccurrence/` no melhor espaço (cache de espaços do fork como referência) + **ledger no cliente** `(plataforma, id_externo) → mapas_id` para idempotência (o Mapas não tem campo de ID externo; o recibo/lease do C1.3 já é do cliente). Limites de taxa e `Retry-After` como no transporte atual                          | `workers/sympla`               | pendente                               |
| **T5 — procedência do mapas-tec-br**   | Rótulo único "Mapas Tec BR" (decisão 1) no `padrão` da instância — nenhum agente individual é gravado                                                                                                                                                                                                                                                                                                                    | `workers/coleta`               | **feita**                              |
| **T6 — ativação**                      | Migração `set ativa = true where slug = 'mapas-tec-br'` **só depois** do primeiro evento publicado com ocorrência na janela (enquanto vazia, a fonte segue inativa e o `coleta.yml` a pula com exit 0 — já implementado na F1); depois, prévia no painel e ativação                                                                                                                                                      | farol-da-cultura               | pendente (humano)                      |

**Ordem restante:** T1 (smoke com JWT) → T4 (fila) → T6 (ativação com o primeiro evento publicado). T0 volta à frente da fila em produção, com o backup como pré-requisito.

## 4. Verificação

- **T1:** transcrição do smoke no `docs/evidencias/` (sem chave privada); rascunho não-listado e publicado-listado; o selo "Farol Destaque" aplicado ao rascunho de teste marca `destaque` na sincronização local.
- **T2/T3:** pgTAP novo (`017_destaque`), testes de worker e app; `pnpm supabase test db`, `pnpm e2e:esqueleto`, `pnpm turbo run typecheck test --force`, `pnpm biome ci .`.
- **T4:** fixtures/loopback do cliente (mesma política do C1.2), nenhum tráfego vivo sem `--autorizado` e decisão humana.
- **T6:** `pnpm --filter @farol/coleta importar mapas-tec-br` contra o local com a instância de teste; depois prévia no painel.

## 5. Decisões do usuário (2ª rodada, 2026-12-12)

| #   | Pergunta            | Decisão                                                                                                                                                                                                                                                      |
| --- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Rótulos dos bots    | **Rótulo único da instância:** "Mapas Tec BR" para todo evento do mapas.tec.br, sem bot nomeado. O que diferencia na vitrine é o selo de destaque.                                                                                                           |
| 2   | Selo de destaque    | mapas.tec.br: o selo **"Farol Destaque"** (id 2, `mapas.tec.br/edicao-de-selo/2/`, descrição "destaque no app" — verificado ao vivo). Ceará: seguem os selos existentes "Destaque Farol da Cultura" e "Destaque Cultura.CE". Funarte: sem selo por enquanto. |
| 3   | Onde aparece no app | **Só na Agenda**: grupo "Destaque" na folha de filtros (Todos os eventos / Destaques) e chip. Sem carrossel na home por enquanto.                                                                                                                            |
| 4   | Espaço do rascunho  | O bot cria a ocorrência já no **melhor palpite de espaço** e o curador corrige no Mapas.                                                                                                                                                                     |
| 5   | Backup              | **Longhorn**, mas **adiado**. Risco registrado: qualquer problema no disco do nó apaga a fila e a base do parceiro; retomar o T0 antes da fila rodar em produção.                                                                                            |

Implementação da rodada: `eventos.destaque` + `importar_agenda` recriada (pgTAP `017`), `seals` no `@select` das três instâncias (confirmado ao vivo no mapas.tec.br e na Rede das Artes), regras `selosDestaque` e `destaqueDe` no worker, contagem de destacados na prévia do painel e grupo/chip "Destaque" na Agenda do app. A procedência do mapas.tec.br ficou no `padrão` = "Mapas Tec BR" (nenhum agente individual é gravado).
