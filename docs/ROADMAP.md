# Farol da Cultura — roadmap

**Atualizado:** 2026-11-20. **Referências:** [plano unificado](PLANO-UNIFICADO-2026-11-16.md)
(contratos e tarefas U0–U8), [plano de melhorias do app](plans/2026-12-11-plano-melhorias-app-pesquisa.md),
[ontologia e fluxo](ONTOLOGIA-E-FLUXO.md), [ADR-0009](adr/0009-ecossistema-institucional.md).

Este documento mostra a ordem de entrega. Ele não substitui os contratos e
gates do plano unificado: cada item aponta para a tarefa U de que é parte.

## 1. Fase 0 por frente (esqueleto ponta a ponta)

Objetivo: um comando local mostra um evento atravessando toda a corrente
(scraper → painel → envio → instância → sincronização → app Android e web) e
mostra também que um evento aprovado, mas não incorporado, fica fora da agenda.
Cada frente entrega só a fatia mais fina que se liga à seguinte.

A instância usada na Fase 0 é uma **instância de teste local** (stub HTTP com
fixtures, só em `127.0.0.1`). Ela prova o protocolo de confirmação, não uma
incorporação real em Mapas Culturais.

| Tarefa | Frente            | Entrega                                                                                                                      | Depende de             | Parte de         |
| ------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------- |
| S0.1   | Docs              | README como mapa das frentes, este roadmap, seção no plano unificado                                                         | —                      | —                |
| S0.2   | F1 Dados          | tabela privada de vínculo coletado ↔ institucional e RPCs `registrar_incorporacao`/`confirmar_incorporacao`, com RLS e pgTAP | —                      | U1.5, U3.2, U3.3 |
| S0.3   | F2 Coleta         | `workers/sympla` com parser e normalização de uma fixture, gravação restrita idempotente                                     | S0.2                   | U2.1–U2.4        |
| S0.4   | F3/F4 Painel      | login local, lista de coletados, aprovar, exportar, registrar incorporação, estado da confirmação                            | S0.2, S0.3             | U5.1–U5.4        |
| S0.5   | F5 Sincronização  | instância de teste local; `workers/coleta` aceita base só local                                                              | —                      | U1.5, U3.3       |
| S0.6   | F4/F5 Confirmação | após a sincronização, conferir na API da instância o ID e o conteúdo e confirmar o vínculo                                   | S0.2, S0.5             | U3.3             |
| S0.7   | F6 App            | alvo web habilitado: agenda, busca, detalhe, favoritos no navegador                                                          | —                      | U8.1–U8.2        |
| S0.8   | F7 Hospedagem     | imagem estática única para painel e app web, manifests Skaffold que renderizam, sem deploy                                   | S0.4, S0.7             | U8.4             |
| S0.9   | Todas             | `pnpm e2e:esqueleto` local e no CI, com o caso negativo como asserção                                                        | S0.3, S0.4, S0.6, S0.7 | U3.5, U5.5       |
| S0.10  | Gate              | verificação independente e atualização do status no README                                                                   | todas                  | U7.3 (prévia)    |

```text
Raízes em paralelo: S0.1, S0.2, S0.5, S0.7
S0.2 ──► S0.3 ──► S0.4
S0.2 + S0.5 ──► S0.6
S0.4 + S0.7 ──► S0.8
S0.3 + S0.4 + S0.6 + S0.7 ──► S0.9
todas ──► S0.10
```

Limites da Fase 0: nenhum deploy, segredo, coleta viva, escrita em instância
real ou publicação em loja. Coleta externa em rede, CSV compatível de 29 colunas
e contratos completos de múltiplas instâncias ficam para o roadmap mínimo.

## 2. Roadmap mínimo depois da Fase 0

| Marco                           | Resultado                                                                                                     | Tarefas U         | Gates humanos                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------- |
| M1 Dados reais do piloto        | agenda do Ceará sincronizada no Supabase hospedado; app Android interno                                       | U0.2, U1          | projeto/capacidade (D3), permissão da Secult, ativar `coleta.yml` |
| M2 Coleta externa               | Sympla, depois Outgo e um segundo recorte homologado; replay, concorrência e agendamento desligado por padrão | U2                | permissão, cobertura e ativação por fonte                         |
| M3 Curadoria completa           | decisão auditada, preparação de envio, CSV compatível com o legado, painel operacional                        | U3.1–U3.2, U4, U5 | exceção CSV/Edge, canal de alerta                                 |
| M4 Primeira instância real      | contrato e permissão de uma instância, confirmação contra a API real, instâncias com base compartilhada       | U1.5, U3.3–U3.5   | permissão institucional, política de revalidação                  |
| M5 Três plataformas publicáveis | Android, iOS e web com paridade testada; hospedagem no modelo do painel; corte e aposentadoria do legado      | U6, U7, U8.3–U8.4 | lojas, Apple, hospedagem, janela de corte                         |

### Expansão da coleta externa (U2)

| Ordem | Fonte              | Próxima prova                                                                                                                                            |
| ----- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Sympla             | Aproveitar o parser de detalhe existente e provar descoberta, fim de paginação e cobertura por HTTP no recorte; navegador só se necessário e autorizado. |
| 2     | Outgo              | Confirmar recorte municipal, paginação e ID estável; testar a leitura do HTML renderizado no servidor se não houver feed autorizado.                     |
| 3     | Ingresse           | Buscar contrato de catálogo autorizado; avaliar navegador apenas se o catálogo público for permitido e depender de renderização.                         |
| 4     | Bilheteria Digital | Provar busca, recorte e ID estável no detalhe; a vitrine HTML, sozinha, não é cobertura.                                                                 |

M2 tem como mínimo Sympla, Outgo e dois recortes testados. Ingresse e
Bilheteria Digital ampliam U2 depois desse mínimo.
O [plano dos crawlers](plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md)
registra evidências, tarefas e critérios de aceite. Uma fonte só avança para
operação após aceite técnico, permissão, cobertura comprovada e aprovação
humana; o aceite da documentação não habilita coleta.

## 3. Direção complementar — Ciclo Carnaval 2027 (SeCult Fortaleza) e pesquisa UX

A pesquisa de produto (Lab.Público/Unifor) e a proposta/Plano de Trabalho do
**Carnaval de Fortaleza 2027** dão o primeiro ciclo operacional de grande porte
sobre a mesma fundação institucional (sem criar produto paralelo e sem depender
dos scrapers externos).

### Decisões de alinhamento (aprovadas em sessão)

1. **Base única do Carnaval = `apps/app` (Expo Android/iOS/web).** Não remediar
   o legado Flutter; auditar os 84 pontos da avaliação heurística contra o app
   Expo (checklist E1.3) e corrigir apenas o que permanecer aberto.
2. **Sem overhead de camada manual paralela (ênfase na limitação).** Mapas
   Culturais continua sendo a referência oficial da agenda. Em vez de criar
   infraestrutura paralela de edição manual, explicitar com clareza no contrato
   operacional e no app a limitação de dependência da fonte oficial e da janela
   de sincronização.
3. **Avaliação, buscas sem resultado e Painel do Carnaval sem login obrigatório
   (LGPD).** Coleta mínima, anônima e agregada via RPCs no mesmo Supabase,
   exibida em visão dedicada no `apps/painel` (atualização < 1 h, sem PII;
   avaliação bloqueada antes do início do evento e condicionada a consentimento).
4. **Avisos conforme a proposta.** Área de avisos universal no app (Android,
   iOS e web) + push Android opt-in no gesto (respeitando `farol-notifications`).
   Seguir artistas, chat e funções sociais continuam atrás de validação
   pós-Carnaval (`plans/2026-12-11-plano-melhorias-app-pesquisa.md`).

### Ordem de execução priorizada (independente dos scrapers)

1. **Infra de produção (M1 / base de F3 do Carnaval):** Supabase hospedado sem
   pausa de 7 dias, domínio + TLS em `deploy/k8s/web.yaml` (hospedagem única
   painel + app web, base para convites E1.7 e QR E2.2), deep links
   `/evento/:id`, upload key Android e ativação de `coleta.yml`.
   **Estado em 12/12/2026:** Supabase `farol-dev` no ar com as migrações até a `…000400`, mas só com o
   seed fictício; a web pública está pronta para publicar (`pnpm web:publicar`, EAS Hosting verificado) e
   espera os passos humanos de [`checklists/publicar-web.md`](checklists/publicar-web.md); lojas em
   [`checklists/publicar-lojas.md`](checklists/publicar-lojas.md).
   **Estado em 29/12/2026:** o Supabase saiu do cloud `farol-dev` para o próprio `base.mutirao.org.br`
   ([ADR-0016](adr/0016-farol-no-base-mutirao.md)), sem a pausa de 7 dias; `farol.app.br` e a coleta já
   gravam e leem no base, e o cloud fica só de leitura até 12/01/2027.
2. **Eixo 1 — Querer ir → Chegar (45%):** checklist auditável dos 84 pontos em
   `apps/app` (E1.3), busca tolerante a erro + filtro "Começa em breve" (E1.4),
   rotas por modo (`a pé`/`ônibus`/`carro`) + informação de volta/último ônibus
   por polo com aviso explícito de indisponibilidade (E1.6), convite WhatsApp
   com link web público `/evento/:id?src=convite` (E1.7), área de avisos + push
   Android opt-in (E1.5) e identidade visual Carnaval via `@farol/tokens` após
   aprovação de design M2 (E1.2).
3. **Eixo 2 + Frente Transversal — Presença → Dado de gestão (45%):** links
   diretos/QR por evento e polo (E2.1/E2.2), avaliação pós-início com
   consentimento LGPD (E2.3), escuta anônima de buscas sem resultado (E2.5) e
   Painel do Carnaval em `apps/painel` com exportação para relatórios diário e
   final (T1/T3/T4). Mecânica de estímulo (E2.4) só após aprovação jurídica da
   SeCult.
4. **Pós-Carnaval — Recorrência, Multi-instância (M4) e Scrapers (M2/M5):**
   seguir espaços local (sem conta) + lembretes locais após teste de interesse,
   conexão de 2ª instância oficial via `public.instancias_oficiais` (já
   preparada), scrapers externos apenas após autorização humana (§12),
   benchmarks ADR-0002/0003, iOS (H3) e arquivamento do legado.

### Fontes oficiais e procedência (ADR-0010, 12/12/2026)

O [ADR-0010](adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md) e o
[plano de 12/12/2026](plans/2026-12-12-plano-fontes-oficiais-e-procedencia.md)
definem a direção que fecha o destino da preparação de envio: **toda a agenda
vem da API de uma instância de Mapas** — Mapa Cultural do Ceará, Rede das
Artes (Funarte) e mapas.tec.br, no catálogo `instancias_oficiais` — e os
scrapers enfileiram candidatos como rascunho no mapas.tec.br. A procedência
("Publicado por": Secult Fortaleza, Cultura.CE, Agenda Farol, Funarte…)
está no catálogo, no worker, no painel e no app, com filtro na Agenda.

| Fatia                                                                                                             | Estado em 12/12/2026                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1 catálogo + worker por instância, F2 procedência, F3 app (rótulo, filtro, município sem limite)                 | feitas, com pgTAP (432 testes), testes dos pacotes e e2e                                                                                                                                                                                                                                                                                                                                  |
| F4 humano: `db push --remote`, prévia da Funarte (`rejeitadas = 0`), migração de ativação, primeira sincronização | **feita em 13/12/2026** (`20261212000500` ativou `rede-das-artes` e `mapas-tec-br`). Aberto: allowlist do user-agent junto ao MinC — o WAF recusa o cliente Node com 403 e hoje só a função de borda (Deno) sincroniza a Rede das Artes                                                                                                                                                   |
| F5 scrapers → mapas.tec.br                                                                                        | detalhada no [plano dedicado](plans/2026-12-12-plano-mapas-tec-br-fila-e-destaque.md) de 12/12/2026. T1 (contrato da fila) **concluído em 13/12** — ver [evidência do smoke](evidencias/mapas-tec-br-smoke-t1.md); T2/T3/T5 (destaque e procedência) feitas; **T4 (fila no worker) e T6 (ativação) pendentes**, e o T0 (backup Longhorn) segue adiado — pré-requisito da fila em produção |

## 4. Melhorias registradas

| Melhoria                                                                                                                      | Onde                                         | Observação                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Regra "todo PR = uma tarefa, com branch próprio" diverge do fluxo real (commit direto na `main`)                              | `AGENTS.md`                                  | exige autorização para editar instruções de agente                                                                                |
| Reconciliar `deploy/` vs `infra/k8s/` num único caminho de deploy (incluindo worker de coleta)                                | `deploy/`, `infra/k8s/`, `skaffold.yaml`     | decisão no [ADR-0011](adr/0011-execucao-web-edge-hospedagem-observabilidade.md) D3 (Proposto); antes de M1/F3 do Carnaval         |
| Chunk do painel acima de 500 kB                                                                                               | `apps/painel`                                | medir antes de dividir; não esconder alterando o limite                                                                           |
| Pendências da fundação: F0-10 (lista, branch `spike/lista`), F0-11 (mapa), checklist de acessibilidade, build iOS nunca feito | `docs/PLANO-APP-MOBILE.md`                   | seguem como gates de M5                                                                                                           |
| ADR-0007 sem decisor assinado                                                                                                 | `docs/adr/0007-importacao-da-agenda.md`      | decisão humana; status corrigido para "Aceito de fato" em 13/12, assinatura ainda pendente                                        |
| Observabilidade de painel, função de borda e workers sem decisão; Expo Observe ainda não integrado no app                     | `apps/*`, `supabase/functions/`, `workers/*` | opções no [ADR-0011](adr/0011-execucao-web-edge-hospedagem-observabilidade.md) D4 (Proposto)                                      |
| Supabase Free pausava após ~7 dias sem uso (resolvido em 29/12/2026)                                                          | cloud `farol-dev`, substituído pelo base     | o Farol saiu para o `base.mutirao.org.br` ([ADR-0016](adr/0016-farol-no-base-mutirao.md)); o cloud é pausado depois de 12/01/2027 |
