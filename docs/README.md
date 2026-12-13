# Documentação — índice, ordem de leitura e vigência

**Vigência verificada em 2026-11-19** (commit `0b59355`).

Regra: todo documento de `docs/` declara o próprio status no topo.

- **Vigente** — orienta o trabalho atual.
- **Histórico** — congelado na data indicada. Descreve o que já foi feito; **não** é ordem de serviço.
- **Stub** — documento ausente, registrado por rastreabilidade.

## Comece por aqui

| Você vai                             | Leia nesta ordem                                                                                                                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entender o produto                   | [`../README.md`](../README.md) → [`ONTOLOGIA-E-FLUXO.md`](ONTOLOGIA-E-FLUXO.md) → [`ROADMAP.md`](ROADMAP.md)                                                                                                                              |
| Trabalhar numa frente                | [`../AGENTS.md`](../AGENTS.md) → [`ROADMAP.md`](ROADMAP.md) → [`PLANO-UNIFICADO-2026-11-16.md`](PLANO-UNIFICADO-2026-11-16.md) (tarefa U correspondente) → [`plans/`](plans/) se houver detalhamento → README da pasta                    |
| Agente/IA sem contexto               | [`../AGENTS.md`](../AGENTS.md) → este arquivo → [`ONTOLOGIA-E-FLUXO.md`](ONTOLOGIA-E-FLUXO.md) → [`ROADMAP.md`](ROADMAP.md) → [`../README.md`](../README.md)                                                                              |
| Mexer em dados, instâncias ou coleta | [`ONTOLOGIA-E-FLUXO.md`](ONTOLOGIA-E-FLUXO.md) §4–§6 → [`PLANO-UNIFICADO-2026-11-16.md`](PLANO-UNIFICADO-2026-11-16.md) §4 → [`adr/0009`](adr/0009-ecossistema-institucional.md) → [`../supabase/`](../supabase/) e `workers/*/README.md` |
| Preparar a máquina                   | [`setup-maquina.md`](setup-maquina.md)                                                                                                                                                                                                    |

Não leia [`PLANO-FASE-0-REVISADO.md`](PLANO-FASE-0-REVISADO.md) nem [`PLANO-APP-MOBILE.md`](PLANO-APP-MOBILE.md) para decidir o que fazer agora: os dois são históricos.

## Vigente

| Documento                                                                                   | Papel                                                                                                                                                                                                             | Verificado |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [`../README.md`](../README.md)                                                              | mapa do produto, frentes F1–F7, estado medido                                                                                                                                                                     | 20/11/2026 |
| [`../AGENTS.md`](../AGENTS.md)                                                              | convenções operacionais, comandos, segurança                                                                                                                                                                      | 20/11/2026 |
| [`../CLAUDE.md`](../CLAUDE.md)                                                              | específico do Claude Code; importa `AGENTS.md`                                                                                                                                                                    | 19/11/2026 |
| [`ONTOLOGIA-E-FLUXO.md`](ONTOLOGIA-E-FLUXO.md)                                              | **glossário único** do domínio e fluxo de 7 etapas                                                                                                                                                                | 19/11/2026 |
| [`ROADMAP.md`](ROADMAP.md)                                                                  | Fase 0 por frente, marcos M1–M5, direção Carnaval 2027 (D1–D4) e ordem dos crawlers                                                                                                                               | 20/11/2026 |
| [`PLANO-UNIFICADO-2026-11-16.md`](PLANO-UNIFICADO-2026-11-16.md)                            | contratos, tarefas U0–U8 e gates                                                                                                                                                                                  | 20/11/2026 |
| [Plano dos crawlers](plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md)               | pesquisa e detalhamento de U2; Sympla C1.1–C1.3 implementados e testados (descoberta, transporte, lease/RPC), sem tráfego vivo; C1.4+ e Outgo/Ingresse bloqueados por autorização pendente (§12)                  | 20/11/2026 |
| [Plano de melhorias do app](plans/2026-12-11-plano-melhorias-app-pesquisa.md)               | plano de produto/UX do app (U8) derivado da pesquisa Farol; higiene heurística distribuída nas etapas E1–E4; propostas 6/7/8 condicionadas a teste                                                                | 11/12/2026 |
| [Publicar a versão web](checklists/publicar-web.md)                                         | roteiro da web pública: estado medido, passos humanos (migração, limpeza do seed, importação real, sincronização diária) e `pnpm web:publicar` com travas                                                         | 12/12/2026 |
| [Publicar nas lojas](checklists/publicar-lojas.md)                                          | roteiro App Store e Google Play: bloqueios de prazo, passos do EAS, formulários de privacidade e texto de loja                                                                                                    | 12/12/2026 |
| [Plano de dados de transporte](plans/2026-12-12-plano-dados-transporte-onibus-fortaleza.md) | pesquisa e sistematização dos dados de ônibus de Fortaleza; Etapa 1 (auditoria) feita; GTFS aberto vencido e sem dia útil; E2–E6 bloqueadas por gates, nenhuma coleta autorizada                                  | 12/12/2026 |
| [mapas.tec.br: fila e destaque](plans/2026-12-12-plano-mapas-tec-br-fila-e-destaque.md)     | detalha a F5/F4 do plano anterior: instância verificada ao vivo, fila de rascunho nativo com JWT, procedência dos bots e agenda de destaque por fonte (moeda de troca com parceiros)                              | 12/12/2026 |
| [Fontes oficiais e procedência](plans/2026-12-12-plano-fontes-oficiais-e-procedencia.md)    | plano que executa o [ADR-0010](adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md): as três fontes de Mapas, procedência "Publicado por" e filtro no app; F1–F3 feitas, F4 humana, F5 depende do mapas.tec.br | 12/12/2026 |
| [`setup-maquina.md`](setup-maquina.md)                                                      | versões exigidas da máquina de desenvolvimento                                                                                                                                                                    | 11/11/2026 |
| [`adr/`](adr/)                                                                              | decisões; cada ADR declara o próprio status e o que o superou                                                                                                                                                     | 19/11/2026 |
| `../apps/*/README.md`, `../workers/*/README.md`, `../packages/*/README.md`                  | como rodar e testar cada pacote                                                                                                                                                                                   | 19/11/2026 |

## Histórico — congelado, não orienta trabalho novo

| Documento                                                                         | Encerrado em | Substituído por                                                                                                     |
| --------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| [`PLANO-FASE-0-REVISADO.md`](PLANO-FASE-0-REVISADO.md)                            | 12/11/2026   | [`ROADMAP.md`](ROADMAP.md) + [`PLANO-UNIFICADO-2026-11-16.md`](PLANO-UNIFICADO-2026-11-16.md)                       |
| [`PLANO-APP-MOBILE.md`](PLANO-APP-MOBILE.md)                                      | 17/11/2026   | [`PLANO-UNIFICADO-2026-11-16.md`](PLANO-UNIFICADO-2026-11-16.md) §U8                                                |
| [Relatório do painel](relatorios/painel-funcional.md)                             | 19/11/2026   | evidência da validação da curadoria em lote                                                                         |
| [Auditoria 84 pontos](relatorios/auditoria-84-pontos.md)                          | 20/11/2026   | mapeamento dos 84 achados heurísticos contra `apps/app` (E1.3)                                                      |
| [Medição das fontes de ônibus](relatorios/transporte-onibus-fortaleza-medicao.md) | 12/12/2026   | evidência da Etapa 1 do [plano de dados de transporte](plans/2026-12-12-plano-dados-transporte-onibus-fortaleza.md) |
| [`relatorios/`](relatorios/)                                                      | —            | evidência datada do que foi medido; não é instrução                                                                 |
| [`evidencias/`](evidencias/)                                                      | —            | prova visual de tela                                                                                                |
| [`checklists/fase-0-contencao.md`](checklists/fase-0-contencao.md)                | —            | documento pronto; a execução dos 7 itens é humana e não ocorreu                                                     |
| [`a11y/f0-ui-native.md`](a11y/f0-ui-native.md)                                    | —            | checklist não executado (TalkBack, VoiceOver, `font_scale`)                                                         |

## Stub

| Documento                                | Situação                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| [`PLANO-EXECUCAO.md`](PLANO-EXECUCAO.md) | a v1.0 nunca foi fornecida a este repositório; o texto original não existe aqui |

## Lacunas conhecidas

- **ADR-0002 (lista) e ADR-0003 (mapa) não existem.** A numeração tem buraco porque F0-10 e F0-11 nunca mediram. As citações a esses ADRs em `AGENTS.md`, `PLANO-APP-MOBILE.md` e `packages/ui-native/src/Collection.tsx` apontam para documento inexistente; até haver medição, a escolha de lista e de mapa é provisória.
- **F0-10 e F0-11 seguem abertos** — ver [`relatorios/portao-0.md`](relatorios/portao-0.md).
- Pendências técnicas abertas da Fase 0 (corrida TOCTOU, unicidade de vínculo, TLS do ingress, i18n no painel) estão listadas no [README raiz](../README.md#estado-por-frente).
