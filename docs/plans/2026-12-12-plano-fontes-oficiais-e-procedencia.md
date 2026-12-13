# Plano — fontes oficiais de Mapas e procedência do evento

**Status:** Vigente (2026-12-12). Executa o [ADR-0010](../adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md). Objetivo final: **distinguir na agenda de onde cada evento vem** (Funarte, Secult Fortaleza, Cultura.CE, Agenda Farol, subsites…) e **filtrar por isso no app**, com toda a agenda vinda de uma instância de Mapas.

## Decisões do usuário (2026-12-12)

| #   | Pergunta                                 | Decisão                                                                                                                                                 |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Congelar a coleta própria e a curadoria? | Sim: congelar, não apagar. A curadoria passa para o mapas.tec.br.                                                                                       |
| 2   | Fila no mapas.tec.br                     | **A:** rascunho nativo (`status 0`) com chave de aplicativo por scraper.                                                                                |
| 3   | Funarte e território                     | Ingerir tudo e filtrar por município no app.                                                                                                            |
| 4   | `rule.duration = 0`                      | `fim` nulo para todas as fontes.                                                                                                                        |
| 5   | Rótulos                                  | "Secult Fortaleza", "Cultura.CE", "Agenda Farol", "Funarte · Rede das Artes"; texto "Publicado por …"; agente individual sem rótulo e sem nome gravado. |
| 6   | Filtro por procedência                   | Nesta entrega.                                                                                                                                          |

## Fatias

Um branch, um commit por fatia. Cada fatia deixa testes e tipos verdes.

| Fatia  | Entrega                                                                                                                                                                                                                                                                                                                                                                                                                                  | Estado                                    |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **F0** | ADR-0010, ontologia §3–§5, índice, este plano, roadmap e nota no plano unificado.                                                                                                                                                                                                                                                                                                                                                        | Feita                                     |
| **F1** | Catálogo com as três fontes (`rede-das-artes` e `mapas-tec-br` nascem inativas; `subsite_id`; uma integral ativa por (base, escopo)). Worker, função de borda e painel por instância. Parser aceita o contrato da Funarte (lista em `acessibilidade_fisica`), fuso por UF, `duration 0` sem fim, escopo do subsite. `coleta.yml` com matriz de instâncias. `agenda_atualizada_em()` devolve a sincronização mais antiga entre as ativas. | Feita                                     |
| **F2** | Procedência: colunas em `eventos`, `importar_agenda` recriada, regras por instância no worker, contagem na prévia do painel.                                                                                                                                                                                                                                                                                                             | Feita                                     |
| **F3** | App: "Publicado por" no cartão e no detalhe, filtro por procedência, filtro de município que funciona com muitos municípios, texto da fonte sem citar só o Ceará, fallback para banco sem a migração.                                                                                                                                                                                                                                    | Feita                                     |
| **F4** | **Humano:** `db push --remote` das migrações, prévia da Funarte no painel (`rejeitadas = 0`), migração que ativa `rede-das-artes`, primeira sincronização.                                                                                                                                                                                                                                                                               | Pendente (decisão humana)                 |
| **F5** | Scrapers → mapas.tec.br (D2). Ver pré-requisitos abaixo.                                                                                                                                                                                                                                                                                                                                                                                 | **Não iniciada:** pré-requisitos ausentes |

## Ordem de implantação (F4)

1. `pnpm supabase db push --remote --dry-run` deve listar três migrações: `20261212000100`, `20261212000200` e `20261212000300`. Aplicar.
2. Publicar o app só **depois** das migrações. O app antigo ignora as colunas novas; o app novo repete a consulta sem elas se o banco ainda não as tiver, então a ordem errada não derruba a agenda, apenas some o rótulo.
3. Painel e função de borda (`instancias-oficiais`): publicar juntos, porque o contrato `listar` mudou.
4. Prévia da Funarte no painel: conferir `rejeitadas = 0`, as contagens por procedência e os municípios.
5. Migração de ativação: `update public.instancias_oficiais set ativa = true where slug = 'rede-das-artes'`. Só depois disso `coleta.yml` (matriz) passa a sincronizá-la.

## F5 — scrapers → mapas.tec.br

**Pré-requisitos (nenhum cumprido em 2026-12-12):**

1. Instância no ar, com backup, monitoração e e-mail (P0 do runbook de 2026-12-09 do `RedeMapas/mapas`).
2. API verificada: criar evento em rascunho com chave de aplicativo (JWT + `MapasSDK-REQUEST`), com ocorrência e espaço.
3. Espaço obrigatório: o rascunho precisa de um `spaceId`. O casamento de espaço que o ingestor do fork faz (cache de espaços + pontuação) precisa de dono.
4. Um usuário e uma chave por scraper; a regra de procedência do mapas.tec.br (dono → rótulo) entra em `workers/coleta/src/procedencia.ts`.
5. Corte da transição dos eventos "Agenda Farol" já no Mapa do Ceará (a ontologia veda deduplicar entre bases).

**Quando começar:** `workers/sympla` troca o destino de `registrar_coleta_minima` por um cliente do rascunho nativo, mantendo limites, lease e recibo no cliente. A coleta própria (`public.events`) e a curadoria do painel ficam congeladas (D7), sem remover nada.

## Verificação

| O quê                  | Comando                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------ |
| Worker                 | `pnpm --filter @farol/coleta test` e `typecheck`                                     |
| App                    | `pnpm --filter @farol/app test` e `typecheck`                                        |
| Painel                 | `pnpm --filter @farol/painel test`, `typecheck` e `build`                            |
| SQL (pgTAP)            | `pnpm supabase migration up` e `pnpm supabase test db`                               |
| Corrente ponta a ponta | `pnpm e2e:esqueleto` (Docker, pilha isolada nas portas `64321`/`64322`)              |
| Tudo                   | `pnpm turbo run typecheck test --force`, `pnpm run check:tooling`, `pnpm biome ci .` |
