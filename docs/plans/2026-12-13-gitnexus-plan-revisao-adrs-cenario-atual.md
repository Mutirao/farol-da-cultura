# GitNexus Engineering Plan

> Task: Revisar os ADRs (`docs/adr/`) e os ponteiros normativos a partir do cenário atual do produto, com foco nas tensões de modelagem e nos desvios entre decisão registrada e código implementado.
> Evidence verified at commit 9456bfef5524c78b5531d7b1bb959c33d1535948; GitNexus index refreshed this session (`node .gitnexus/run.cjs analyze --index-only`, sem `--pdg`; o processo MCP manteve banner de staleness em cache, então toda afirmação crítica foi reconfirmada em fonte).
> Evidence provenance schema 2; global dirty digest df57cda1a23968c83d28a31643fb277cc894869386d0910b36879b0f5bf38094; cited-path manifest 46 sorted entries; exact generated plan path excluded.

## 1. Objective

Alinhar os Architectural Decision Records (`docs/adr/0001`–`0010`), os índices de vigência (`docs/README.md`, `docs/ONTOLOGIA-E-FLUXO.md`, `docs/ROADMAP.md`, `AGENTS.md`) e as fronteiras hoje sem ADR (`ADR-0011` e `ADR-0012` propostos) ao estado real do repositório em `9456bfef5524c78b5531d7b1bb959c33d1535948`, sem reescrever decisão histórica nem antecipar gate humano pendente [verified].

O plano trata as **quatro tensões de modelagem** da síntese DDD e os desvios acumulados entre 11/11 e 13/12/2026:

1. Dois vocabulários coexistindo: `public.eventos`/`espacos` (agenda viva) vs `public.events`/`spaces` (coleta legada congelada por ADR-0010 D7) [verified].
2. Identidade institucional plena `(base, tipo_entidade, id)` vs chave ativa `(fonte, id_externo)` e favoritos `fonte:id_externo` (deduplicação adiada para U3.5) [verified].
3. Procedência e selos de destaque como mapa `CONFIG` em código (`workers/coleta/src/procedencia.ts`), divergindo do texto original do ADR-0010 D3 [verified].
4. Fronteira operacional e superfícies vivas sem ADR: ativação das três fontes, WAF 403 do MinC em `rede-das-artes`, Edge Function Deno `instancias-oficiais`, hospedagem `deploy/` × `infra/k8s/`, observabilidade de painel/Edge e camada anônima do Carnaval 2027 [verified].

## 2. Current Behaviour

Os ADRs foram escritos em ondas (11–12/11, 16–17/11, 30/11, 12/12) e a implementação de 12–13/12 deixou desvios objetivos:

- **`docs/adr/0001-divergencias-plano-docs-2026-11.md` (L1–59):** registra as 27 divergências da Fase 0 [verified]. `V20` (Refine), `V22` (Expo Observe) e `V24` ("executor de testes do app decidido antes da Fase 2 (ADR)") já tiveram desfecho prático: `apps/app/package.json` usa `"test": "vitest run"` sem ADR formal [verified].
- **`ADR-0002`/`ADR-0003` (ausentes):** `docs/README.md` (L66) e `AGENTS.md` (L89) registram o buraco [verified]. Na prática `apps/app/src/agenda/ui.tsx` (L3) usa `Collection` (`packages/ui-native/src/Collection.tsx` L4, comentário `shortcut:` esperando ADR-0002) e `apps/app/src/app/(tabs)/mapa.tsx` (L18) lista espaços abrindo o app de mapas do aparelho, sem `expo-maps`/`react-native-maps` em `apps/app/package.json` [verified].
- **`docs/adr/0004-observabilidade.md` (L3, L24, L30–31):** `Status: Aceito` dizendo "painel nasce na Fase 3; Edge Functions ainda não têm ADR — revisar este ADR quando essas superfícies existirem" [verified]. Hoje `apps/painel` existe (React-admin 5.15.7 + ra-supabase 4.0.0, servido em `painel.farol.app.br` por `deploy/README.md` L6–26) e `supabase/functions/instancias-oficiais/index.ts` está implementada; `apps/app/package.json` ainda não integra Expo Observe [verified].
- **`docs/adr/0005-app-web.md` (L3, L16, L28, L34–36):** cabeçalho aponta superação pelo ADR-0009, mas as consequências ainda dizem "mobile-only" e "uma tarefa futura abre um ADR de execução" [verified]. Hoje `apps/app/app.config.ts` (L39–43) declara `platforms: ["ios", "android", "web"]` com `web: { output: "single" }`, `apps/app/src/app/(tabs)/_layout.tsx` (L10) roda `NativeTabs` na web, `apps/app/src/agenda/favoritos.web.ts` persiste em `localStorage` (`farol:favoritos-v1`) e `deploy/README.md` + `skaffold.yaml` empacotam `farol.app.br` e `painel.farol.app.br` numa imagem nginx única [verified].
- **`docs/adr/0006-painel.md` (L3):** já corretamente marcado como histórico superado pelo ADR-0008 [verified].
- **`docs/adr/0007-importacao-da-agenda.md` (L3, L5, L15, L47, L56):** segue `Status: Proposto` com `Decisores: _______`, afirma "Sem painel" e "um runtime Deno que o repositório ainda não tem" [verified]. Na realidade foi implementado, generalizado em `20261120000300_instancias_e_cobertura_integral.sql`, estendido pelo ADR-0010, roda em matriz no `.github/workflows/coleta.yml` (L33: `[mapa-cultural-ce, rede-das-artes, mapas-tec-br]`) e é acionado também pela Edge Function Deno `supabase/functions/instancias-oficiais/index.ts` [verified].
- **`docs/adr/0008-plataforma-unificada.md` (L3, L42, L49, L52, L75–77):**
  - Itens 3–4 (`public.events` + curadoria): congelados pelo ADR-0010 D7, sem referência cruzada [verified].
  - Item 5 (`importar_agenda` restrito a `mapa-cultural-ce`): superado por `20261120000300`, `20261212000200` e `20261212000500` [verified].
  - Item 6 (Auth): diz que o adaptador de magic link "ainda precisa ser implementado"; `apps/painel/src/supabaseClient.ts` (L16–22) liga `detectSessionInUrl: true`, `apps/painel/src/authProvider.ts` (L30–58) consome o fragmento no `checkAuth` além do `verifyOtp`, e `apps/painel/src/dataProvider.ts` passou a enviar o header `apikey` para chaves `sb_publishable_*` [verified].
  - Item 7 (CSV): declara "a única exceção Edge proposta é exportações"; a exportação foi construída em SQL puro (`gerar_exportacao_mapas`/`baixar_exportacao_csv` chamados em `apps/painel/src/eventos/acoes.ts` L95–132, com paridade SHA-256 em `packages/compat-csv/src/index.ts`), e a Edge Function que de fato existe é `instancias-oficiais` [verified].
  - Consequências (L75–77): ainda afirmam que `AGENTS.md` aponta Refine; `AGENTS.md` (L20) já documenta React-admin 5 + ra-supabase 4 [verified].
- **`docs/adr/0009-ecossistema-institucional.md` (L3, L20, L29–31):** trata a Funarte como exemplo não comprovado, repete que o ADR-0007 restringe o snapshot a `mapa-cultural-ce` e não referencia o ADR-0010 nem a camada de avisos/escuta anônima do Carnaval 2027 (`supabase/migrations/20261120000400_carnaval_interacoes_e_avisos.sql`, `apps/app/src/agenda/interacoes.ts`) [verified].
- **`docs/adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md` (L3, L22, L47, L87, L91–92, L119):** é o ADR mais recente e já é o mais defasado em relação ao código:
  - Registra `mapas.tec.br` em `503` "contrato da API não verificado" e lista isso como pendência 1 [verified]. Superado: `docs/plans/2026-12-12-plano-mapas-tec-br-fila-e-destaque.md` (§1 e §3/T1) e `docs/evidencias/mapas-tec-br-smoke-t1.md` registram a instância viva e o **smoke T1 concluído em 13/12** com escrita real por JWT: rascunho (`status: 0`) não vaza para `find`/`findOccurrences`, publicação com `PATCH /event/single/{id}` aparece, selo "Farol Destaque" chega em `seals`, e o corpo da ocorrência exige `application/x-www-form-urlencoded` no nível raiz (JSON não é parseado) [verified].
  - **D3 (L47)** diz que no `mapas.tec.br` "o dono do rascunho identifica a plataforma" e vira procedência; a 2ª rodada de 12/12 (decisão 1) e `workers/coleta/src/procedencia.ts` (L56–65) adotaram **rótulo único "Mapas Tec BR"**, com a diferenciação na vitrine vindo do selo (`eventos.destaque`, `20261212000400_destaque_do_evento.sql`) [verified].
  - **Não registra a agenda de destaque por fonte** (`eventos.destaque` + `selosDestaque`), nem a **ativação humana de 13/12** (`20261212000500_ativar_fontes_oficiais.sql` liga `rede-das-artes` e `mapas-tec-br`, contradizendo "Não autoriza ... ativar as linhas" em L87), nem o **WAF 403 do MinC** que faz o worker Node sair como `ignorada` enquanto a Edge Function Deno passa (`workers/coleta/src/importar.ts` L41–57) [verified].
- **Ponteiros transversais fora de sincronia:**
  - `docs/ONTOLOGIA-E-FLUXO.md` (L108) ainda diz "O algoritmo atual de snapshot está autorizado somente para `mapa-cultural-ce`", contradizendo as três instâncias ativas com `cobertura_integral = true` [verified].
  - `docs/README.md` (L3, L41) declara vigência em `2026-11-19 (0b59355)` e `adr/` verificado em 19/11/2026 — anterior ao ADR-0010 e à ativação [verified].
  - `AGENTS.md` (L29, L73–79) não lista o ADR-0010 em "Decisões vigentes" e cita a reconciliação `deploy/` vs `infra/k8s/` sem ADR [verified].

## 3. Relevant Architecture

Regras de governança estabelecidas pelos próprios documentos:

1. **Registro append-only (`docs/adr/0000-modelo.md`, `docs/adr/0006-painel.md` L3, `docs/README.md` L5–9):** ADR antigo não é apagado nem reescrito; mudança de direção usa atualização de **Status**, bloco **Revisão/Adendo datado** com referência cruzada, ou **novo ADR** declarando o que supera [verified].
2. **Direção aceita ≠ implementação provada ≠ gate humano (`docs/adr/0009` L48–55, `docs/adr/0010` L85–88):** documentação não declara homologação institucional, permissão de coleta viva, backup configurado ou deploy sem evidência executada [verified].
3. **Hierarquia documental (`docs/README.md` L11–20, `docs/PLANO-UNIFICADO-2026-11-16.md` §2.1):** `docs/adr/` guarda decisões; `ONTOLOGIA-E-FLUXO.md` fixa glossário e fronteiras; `ROADMAP.md` e o plano unificado definem ordem e gates; `AGENTS.md` exige autorização explícita para mudar (`PLANO-UNIFICADO-2026-11-16.md` L48) [verified].

Bounded Contexts governados pelos ADRs: **Sincronização Institucional** (`workers/coleta`, `instancias-oficiais`, `public.instancias_oficiais`, `importar_agenda`) — ADR-0007/0009/0010; **Agenda Pública** (`apps/app`, `public.eventos*`) — ADR-0004/0005/0009/0010 e lacunas 0002/0003; **Comunicação e Escuta (Carnaval 2027)** (`avisos_publicos` + `private.*` anônimas) — hoje só em `docs/ROADMAP.md` §3, sem ADR; **Coleta Externa** (`workers/sympla`) — ADR-0008/0009/0010 D2; **Curadoria, CSV e Vínculo** (`apps/painel/src/eventos/`, `packages/compat-csv`) — ADR-0006 (histórico), ADR-0008, congelado por ADR-0010 D7 [verified].

## 4. GitNexus Findings

Navegação no grafo (`repo: "farol-da-cultura"`); cada achado crítico reconfirmado em fonte por causa do cache de staleness do servidor MCP:

- **`query {search_query: "coleta importar instancias oficiais mapas culturais sincronizacao"}`:** fluxos `CriarOperacaoInstancias → ProcedenciaDe / DestaqueDe / FusoDaUF / Coordenadas` e `Importar → ProcedenciaDe`, ligando `workers/coleta/src/mapaCultural.ts:normalizar` ao cron Node e à Edge Function Deno [graph][verified].
- **`impact {target: "procedenciaDe", direction: "upstream", maxDepth: 3}`:** `risk: HIGH`, `impactedCount: 5` (`d=1: 1`, `d=2: 2`, `d=3: 2`), 2 processos raiz (`importar.ts:importar`, `instancias.ts:criarOperacaoInstancias`) e 3 módulos [graph][verified]. Explica por que a regra de procedência/destaque em código tem raio alto e precisa estar fielmente descrita no ADR-0010 [inferred].
- **`impact {target: "criarOperacaoInstancias", direction: "upstream", maxDepth: 3}`:** `risk: LOW`, `impactedCount: 1` (`d=1: supabase/functions/instancias-oficiais/index.ts`) [graph][verified]. Confirma que a única Edge Function do repositório é `instancias-oficiais`, não a exportação CSV prevista no ADR-0008 item 7 [verified].
- **`impact {target: "criarAuthProvider", direction: "upstream", maxDepth: 3}`:** `risk: LOW`, `impactedCount: 2` (`d=1: apps/painel/src/app.tsx:App`; `d=2: apps/painel/src/main.tsx`) [graph][verified]. Ponto único do auth OTP + magic link citado no ADR-0008 item 6 [verified].
- **`context {name: "buscarAgenda", file_path: "apps/app/src/agenda/dados.ts"}`:** `epistemic: "exact"`, chamado por `AgendaProvider.tsx:recarregar`; consome `procedencia`, `procedencia_nome` e `destaque` com fallback de schema [graph][verified].
- **`context {name: "curarEvento", file_path: "apps/painel/src/eventos/acoes.ts"}`:** `epistemic: "exact"`, chamado por `EventoShow.tsx:curar`; confirma o isolamento do fluxo congelado por ADR-0010 D7 [graph][verified].

## 5. Statement-Level PDG Findings

**Seção vazia por construção:** a tarefa altera apenas documentos de governança (`docs/adr/`, `docs/ONTOLOGIA-E-FLUXO.md`, `docs/README.md`, `docs/ROADMAP.md`, `AGENTS.md`), sem tocar ramificação, mutação de estado ou ordem de execução em código; o índice local foi atualizado sem a camada `--pdg` [verified]. Um PR futuro que execute os refactors adiados (mover `CONFIG` de `procedencia.ts` para catálogo SQL, cliente de fila em `workers/sympla`) deve abrir plano próprio com fatias PDG nas funções alteradas [inferred].

## 6. Proposed Changes

Mudanças **exclusivamente documentais**, respeitando `docs/adr/0000-modelo.md`: preservar texto histórico, datar adendos e marcar o que ainda exige aceite humano.

### 6.1 Emendas nos ADRs existentes

1. **`docs/adr/0007-importacao-da-agenda.md`** — cabeçalho (`Status`, `Decisores`) e novo bloco de revisão (L3–24).
   - _Responsabilidade:_ encerrar o estado anacrônico `Proposto` com `Decisores: _______`.
   - _Mudança:_ `Status` → `Aceito (contrato histórico do piloto Ceará); ampliado por ADR-0009 e ADR-0010`; bloco `**Revisão 2026-12-13:**` registrando catálogo com 3 fontes ativas (`20261212000500`), matriz do `coleta.yml` e a Edge Function Deno que hoje executa prévia e sincronização manual pelo painel.
   - _Restrição:_ não editar `Contexto` nem `Alternativas consideradas` de 12/11/2026.

2. **`docs/adr/0008-plataforma-unificada.md`** — `Status` (L3) + bloco `**Revisão de vigência (2026-12-13):**` no topo, sem apagar o registro de 16/11.
   - _Mudança:_ D6 **implementada e em operação** (`apps/painel`, `dataProvider` com header `apikey` para `sb_publishable_*`); itens 3–4 **congelados por ADR-0010 D7**; item 5 **ampliado** para `public.instancias_oficiais`; item 6 **implementado** (OTP + consumo de link mágico); item 7 **resolvido em SQL puro** (`gerar_exportacao_mapas` + `@farol/compat-csv`), com a Edge Function real sendo `instancias-oficiais` (encaminhada ao ADR-0011).

3. **`docs/adr/0009-ecossistema-institucional.md`** — `Referências` (L6) e `Relação com decisões anteriores` (L27–33).
   - _Mudança:_ incluir ADR-0010 nas referências e bloco `**Evolução desde 2026-11-17 (verificado em 2026-12-13):**` com: (a) ADR-0010 fechou destino dos scrapers, catálogo das 3 fontes e medição/ativação da `rede-das-artes` — confirmação formal do MinC sobre base compartilhada **continua pendente**; (b) o guard do ADR-0007 virou `public.instancias_oficiais`; (c) o app web foi implementado (S0.7–S0.8, `farol.app.br`); (d) a camada do Carnaval 2027 preserva a fronteira institucional (ver ADR-0012).

4. **`docs/adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md`** — `Status`, D3, novo `**Adendo 2026-12-13**`, `Limites de autorização` (L85–88) e `Pendências` (L90–96). É a emenda de maior valor do plano.
   - _Mudança:_
     - **D3 revisada (2ª rodada, 12/12):** rótulo único "Mapas Tec BR" no `mapas.tec.br`, sem bot nomeado; diferenciação por **selo de destaque** → `eventos.destaque` (`20261212000400`), selos "Farol Destaque", "Destaque Farol da Cultura" e "Destaque Cultura.CE" — registrar a agenda de destaque por fonte, hoje ausente do ADR.
     - **Pendência 1 encerrada:** API do `mapas.tec.br` verificada e **smoke T1 concluído em 13/12** (`docs/evidencias/mapas-tec-br-smoke-t1.md`): rascunho não vaza, publicação aparece, `seals` chega, e o contrato da ocorrência é `form-urlencoded` no nível raiz com `description` e `price` obrigatórios. Substituir "503 / contrato não verificado" por adendo datado, preservando a medição original de 12/12.
     - **Pendência 2 encerrada / limite de autorização atualizado:** `20261212000500` ativou `rede-das-artes` e `mapas-tec-br` por decisão humana em 13/12, após prévia com `rejeitadas = 0` — reescrever a frase de L87 que ainda diz que ativar não está autorizado, mantendo a trava para `db push` e para escrita não autorizada.
     - **Riscos operacionais vivos:** (i) WAF do MinC responde 403 ao cliente Node, e o worker sai `ignorada` com exit 0 (`importar.ts` L41–57) enquanto o Deno da Edge Function passa — caminho definitivo é allowlist institucional do user-agent; (ii) backup Longhorn do `mapas.tec.br` **adiado** (T0), pré-requisito da fila D2 em produção.
     - **Tensões remanescentes nas Consequências:** `CONFIG` de procedência/destaque em código (migrar ao catálogo quando crescer) e evolução aditiva de identidade `(fonte, id_externo)` → `(base, tipo_entidade, id)` com U3.5.

5. **`docs/adr/0004-observabilidade.md`** — `Status` (L3) + adendo datado após L31.
   - _Mudança:_ manter Expo Observe como decisão vigente do `apps/app` (registrando que a integração ainda **não** foi instalada em `apps/app/package.json`) e acionar formalmente o gatilho previsto em L31: `apps/painel` e a Edge Function `instancias-oficiais` já existem, logo a decisão multi-superfície vai ao **ADR-0011 (Proposto)**.

6. **`docs/adr/0005-app-web.md`** — `Status` (L3) + nota após L36.
   - _Mudança:_ registrar que a execução web ocorreu (`platforms` com `web`, `output: "single"`, `NativeTabs` na web, `favoritos.web.ts`, hospedagem `deploy/`) e apontar o **ADR-0011** como o "ADR de execução" que o próprio L36 previa.

7. **`docs/adr/0001-divergencias-plano-docs-2026-11.md`** — `Status` (L3), uma linha.
   - _Mudança:_ marcar caráter histórico da Fase 0 e apontar o desfecho de `V20` (ADR-0008), `V22` (ADR-0004) e `V24` (Vitest adotado em `apps/app`, sem ADR).

### 6.2 Novos ADRs (nascem `Status: Proposto`)

8. **`docs/adr/0011-execucao-web-edge-hospedagem-observabilidade.md`** — consolida quatro decisões hoje órfãs ou contraditas:
   1. **Runtime web público** (fecha a pendência do ADR-0005): Expo Router SPA `output: "single"`, `NativeTabs` na web, favoritos em `localStorage` com a mesma interface do nativo, sem UI de terceiros.
   2. **Exceção de Edge Function** (corrige ADR-0007 e ADR-0008 item 7): CSV ficou em SQL + `@farol/compat-csv`; a Edge Function autorizada é `instancias-oficiais` (prévia/sync manual autenticada por `current_curator()`, que hoje também contorna o WAF 403 do MinC).
   3. **Hospedagem e reconciliação `deploy/` × `infra/k8s/` × EAS**: registrar `deploy/Dockerfile` + `deploy/k8s/` + `skaffold.yaml` + `imagem-web.yml` (`farol.app.br`, `painel.farol.app.br`) como caminho principal, `pnpm web:publicar` como alternativa, e **propor** decisão explícita sobre aposentar ou unificar o spike `infra/k8s/` (CronJob do worker vs `coleta.yml`).
   4. **Observabilidade multi-superfície** (fecha o gatilho do ADR-0004): opções para `apps/app`, `apps/painel`, `instancias-oficiais` e `workers/*`, deixando a escolha como decisão humana aberta.

9. **`docs/adr/0012-comunicacao-escuta-publica-lgpd.md`** — formaliza as decisões D1–D4 do Carnaval 2027 que só existem em `docs/ROADMAP.md` §3 e em `20261120000400_carnaval_interacoes_e_avisos.sql`, fixando a fronteira com o ADR-0009: `public.avisos_publicos` é camada de comunicado operacional (nunca edita `public.eventos`) e `private.{avaliacoes_eventos,buscas_sem_resultado,uso_agregado}` operam sem login e sem PII [verified].

### 6.3 Ponteiros normativos

10. **`docs/ONTOLOGIA-E-FLUXO.md`** (§6 L108; §3 L55): trocar "autorizado somente para `mapa-cultural-ce`" por referência ao catálogo (fontes com `cobertura_integral` e `ativa`: hoje as três), mantendo a proibição de usar o snapshot para cobertura parcial/Sympla; atualizar L55 citando a medição do ADR-0010 e mantendo pendente a confirmação formal do MinC [verified].
11. **`docs/README.md`** (L3, tabela `Vigente`, `Lacunas conhecidas`): atualizar data/commit de vigência, indexar ADR-0010 e os novos 0011/0012 (`Proposto`), manter ADR-0002/0003 como lacunas reais e atualizar pendências [verified].
12. **`docs/ROADMAP.md` e `AGENTS.md` (condicional):** alinhar §3 do roadmap aos novos ADRs e à ativação das 3 fontes; em `AGENTS.md` (L20, L29, L73–89) acrescentar ADR-0010 (e 0011/0012 propostos) e o estado de `deploy/` — **somente com confirmação explícita do usuário** (`PLANO-UNIFICADO-2026-11-16.md` L48) [verified][assumed].

## 7. Implementation Sequence

1. **Confirmar os bloqueios humanos do §12:** novos ADRs entram como `Proposto`? `AGENTS.md` entra neste PR?
   - _Risco:_ marcar 0011/0012 como `Aceito` sem aprovação humana viola a governança do repositório.
2. **Corrigir os ADRs de sincronização (0007, 0009, 0010):** status do 0007, adendo no 0009 e o adendo 2026-12-13 do 0010 (D3 revisada, destaque, smoke T1, ativação, WAF 403, tensões).
   - _Risco:_ apagar o texto de 12/12 perderia a trilha de auditoria — usar adendo datado.
3. **Reconciliar os ADRs de plataforma (0001, 0004, 0005, 0008):** CSV em SQL, auth implementado, congelamento D7, painel e Edge Function existentes, execução web.
   - _Risco:_ referência pendente ao ADR-0011 — entregar o passo 4 na mesma leva.
4. **Redigir ADR-0011 e ADR-0012** (`Proposto`) seguindo `docs/adr/0000-modelo.md`.
5. **Sincronizar ponteiros** (`ONTOLOGIA-E-FLUXO.md` L55/L108, `docs/README.md`, `docs/ROADMAP.md` e, se autorizado, `AGENTS.md`).
6. **Validar:** comandos do §8 e `git diff --stat` restrito a `docs/` (mais `AGENTS.md` se autorizado).

## 8. Test Strategy

- **Integridade documental (verificação por CLI/`rg`):**
  - Todo ADR `0001`–`0012` tem os campos de `docs/adr/0000-modelo.md` (`Status`, `Data`, `Contexto`, `Decisão`, `Consequências`, `Alternativas consideradas`) [verified].
  - Nenhum link relativo quebrado em `docs/adr/*.md`, `docs/README.md`, `docs/ONTOLOGIA-E-FLUXO.md` e `docs/ROADMAP.md` (as lacunas 0002/0003 são citadas em texto, nunca como link).
  - Zero ocorrências remanescentes de: snapshot "somente `mapa-cultural-ce`"; `Proposto` + `Decisores: _______` no 0007; "exceção Edge = exportações" no 0008 sem nota de supersessão; `503`/"não autoriza ativar" no 0010 sem adendo.
  - `git diff --name-only` sem arquivo de código, SQL ou workflow.
- **Comandos reais (verificados em `package.json`):** `pnpm biome ci .`, `pnpm turbo run typecheck test`, `pnpm run check:tooling` [verified].

## 9. Risk and Impact Analysis

- **Dependentes diretos (d=1) dos símbolos citados, todos fora do escopo de edição:**
  - `procedenciaDe` (`risk: HIGH`; d=1 `mapaCultural.ts:normalizar`, propagando a `importar.ts:importar` e `instancias.ts:criarOperacaoInstancias`): o ADR-0010 revisado deve descrever a regra atual sem alterá-la [graph][verified].
  - `criarOperacaoInstancias` (`risk: LOW`; d=1 `supabase/functions/instancias-oficiais/index.ts`): a Edge Function que o ADR-0011 formaliza [graph][verified].
  - `criarAuthProvider` (`risk: LOW`; d=1 `apps/painel/src/app.tsx:App`): auth descrito na revisão do ADR-0008 [graph][verified].
- **Riscos de governança:** reescrita silenciosa do histórico (mitigar com adendos datados); lavagem de gate humano ao promover 0011/0012 a `Aceito` ou criar 0002/0003 sem medição; edição de `AGENTS.md` sem autorização; `ddd.webp` untracked na raiz entrar no commit por engano [verified].
- **Risco de deriva:** o HEAD avançou duas vezes durante esta sessão de planejamento (`04904b5` → `ae08992` → `9456bfe`); reexecutar o snapshot de evidência antes de aplicar as emendas se novos commits tocarem `workers/coleta`, `apps/painel` ou `docs/` [verified].

## 10. Files Expected to Change

| File                                                            | Symbols / Sections                            | Reason                                                                      |
| --------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------- |
| `docs/adr/0001-divergencias-plano-docs-2026-11.md`              | `Status`                                      | Marcar histórico da Fase 0 e desfecho de V20/V22/V24                        |
| `docs/adr/0004-observabilidade.md`                              | `Status` + Adendo 2026-12-13                  | Acionar o gatilho (painel e Edge Function existem) e apontar ADR-0011       |
| `docs/adr/0005-app-web.md`                                      | `Status` + nota de execução                   | Registrar execução web e apontar ADR-0011                                   |
| `docs/adr/0007-importacao-da-agenda.md`                         | `Status`, `Decisores`, Revisão                | Encerrar `Proposto`/`_______`; alinhar com ADR-0010, matriz e Edge Function |
| `docs/adr/0008-plataforma-unificada.md`                         | `Status` + Revisão 2026-12-13                 | D6/Auth/CSV-em-SQL implementados, congelamento D7, Edge Function real       |
| `docs/adr/0009-ecossistema-institucional.md`                    | `Referências` + Evolução 2026-12-13           | Ligar ADR-0010/0012 e corrigir ponteiro do guard do ADR-0007                |
| `docs/adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md`   | `Status`, D3, Adendo, `Limites`, `Pendências` | 2ª rodada, destaque, smoke T1, ativação 13/12, WAF 403, tensões             |
| `docs/adr/0011-execucao-web-edge-hospedagem-observabilidade.md` | Novo (`Proposto`)                             | Runtime web, Edge Function, hospedagem e observabilidade                    |
| `docs/adr/0012-comunicacao-escuta-publica-lgpd.md`              | Novo (`Proposto`)                             | Camada Carnaval 2027 e fronteira com ADR-0009                               |
| `docs/ONTOLOGIA-E-FLUXO.md`                                     | §3 L55, §6 L108                               | Eliminar contradição do snapshot exclusivo do Ceará                         |
| `docs/README.md`                                                | Vigência, `Vigente`, `Lacunas`                | Atualizar data/commit e indexar ADR-0010/0011/0012                          |
| `docs/ROADMAP.md`                                               | §3                                            | Alinhar aos novos ADRs e à ativação das três fontes                         |
| `AGENTS.md` _(condicional)_                                     | Decisões vigentes, estrutura                  | Incluir ADR-0010 e ponteiros novos, se autorizado                           |

## 11. Reusable Implementation Context

```yaml
implementation_context:
  task_summary: "Revisar ADRs 0001-0010, criar ADR-0011 e ADR-0012 (Proposto) e sincronizar ponteiros normativos com o cenário real do repositório em 2026-12-13, cobrindo as 4 tensões de modelagem, sem reescrever histórico nem alterar código."
  acceptance_criteria:
    - "Nenhum ADR vigente contradiz schema, migrações ativas ou código no commit verificado."
    - "ADR-0007 sai de Proposto/_______; ADR-0008 reflete CSV em SQL, auth implementado e congelamento D7."
    - "ADR-0010 incorpora D3 revisada (rótulo único Mapas Tec BR), eventos.destaque, smoke T1 de 13/12, ativação 20261212000500, WAF 403 do MinC e backup Longhorn adiado."
    - "ADR-0004 e ADR-0005 referenciam ADR-0011 (Proposto) para painel, Edge Function, web e hospedagem."
    - "ADR-0012 (Proposto) formaliza avisos_publicos e telemetria anônima LGPD sem conflitar com ADR-0009."
    - "docs/ONTOLOGIA-E-FLUXO.md L108 deixa de contradizer public.instancias_oficiais e docs/README.md atualiza data/commit de vigência."
    - "Zero alterações em código, SQL ou workflows; ADR-0002 e ADR-0003 seguem sem medição fabricada."

  evidence_provenance:
    schema_version: 2
    head_commit: "9456bfef5524c78b5531d7b1bb959c33d1535948"
    generated_plan_path: "docs/plans/2026-12-13-gitnexus-plan-revisao-adrs-cenario-atual.md"
    global_dirty_digest:
      algorithm: "sha256"
      canonicalization: "gitnexus-evidence-provenance-v2 NUL-framed UTF-8 records"
      value: "df57cda1a23968c83d28a31643fb277cc894869386d0910b36879b0f5bf38094"
    cited_path_manifest:
      - path: ".github/workflows/coleta.yml"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:79207382dd6ec455808f20db7df12a38caeaf67a88b82c67fb264b555ae52791"
        index_digest: "sha256:79207382dd6ec455808f20db7df12a38caeaf67a88b82c67fb264b555ae52791"
        worktree_digest: "sha256:79207382dd6ec455808f20db7df12a38caeaf67a88b82c67fb264b555ae52791"
        untracked_digest: "absent"
      - path: "AGENTS.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:f70fa1c01cf2111760bcf7077b86450dae9623d20e506eff0c619b78737d2977"
        index_digest: "sha256:f70fa1c01cf2111760bcf7077b86450dae9623d20e506eff0c619b78737d2977"
        worktree_digest: "sha256:f70fa1c01cf2111760bcf7077b86450dae9623d20e506eff0c619b78737d2977"
        untracked_digest: "absent"
      - path: "apps/app/app.config.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:b7a080ff6f65d0b5adc6e8edba6b0a868720ec2f84fc9bcfdf7274fcba6dfa70"
        index_digest: "sha256:b7a080ff6f65d0b5adc6e8edba6b0a868720ec2f84fc9bcfdf7274fcba6dfa70"
        worktree_digest: "sha256:b7a080ff6f65d0b5adc6e8edba6b0a868720ec2f84fc9bcfdf7274fcba6dfa70"
        untracked_digest: "absent"
      - path: "apps/app/package.json"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:041bc4a8726ca2d1b2f4b4118a25fb12c1be9d8f7443c08f9dd8e5dea379e3c5"
        index_digest: "sha256:041bc4a8726ca2d1b2f4b4118a25fb12c1be9d8f7443c08f9dd8e5dea379e3c5"
        worktree_digest: "sha256:041bc4a8726ca2d1b2f4b4118a25fb12c1be9d8f7443c08f9dd8e5dea379e3c5"
        untracked_digest: "absent"
      - path: "apps/app/src/agenda/dados.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:602bef44405da7d61097cae08b234611d07fba760197987606277e7c24b00bfe"
        index_digest: "sha256:602bef44405da7d61097cae08b234611d07fba760197987606277e7c24b00bfe"
        worktree_digest: "sha256:602bef44405da7d61097cae08b234611d07fba760197987606277e7c24b00bfe"
        untracked_digest: "absent"
      - path: "apps/app/src/agenda/favoritos.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:915a9d43d9e724da07eeeb1b268cab19ed1ce04ddb3f13c3097a0f635ed09433"
        index_digest: "sha256:915a9d43d9e724da07eeeb1b268cab19ed1ce04ddb3f13c3097a0f635ed09433"
        worktree_digest: "sha256:915a9d43d9e724da07eeeb1b268cab19ed1ce04ddb3f13c3097a0f635ed09433"
        untracked_digest: "absent"
      - path: "apps/app/src/agenda/favoritos.web.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:1e6c58dbc8357687980465183e33561b21876083eb1b6d6c455d4ab4f5bcaf7c"
        index_digest: "sha256:1e6c58dbc8357687980465183e33561b21876083eb1b6d6c455d4ab4f5bcaf7c"
        worktree_digest: "sha256:1e6c58dbc8357687980465183e33561b21876083eb1b6d6c455d4ab4f5bcaf7c"
        untracked_digest: "absent"
      - path: "apps/app/src/agenda/interacoes.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:28c6fb73121ffba5711962a21472d37d9eec9e4a2d6408ef82adbee239719d29"
        index_digest: "sha256:28c6fb73121ffba5711962a21472d37d9eec9e4a2d6408ef82adbee239719d29"
        worktree_digest: "sha256:28c6fb73121ffba5711962a21472d37d9eec9e4a2d6408ef82adbee239719d29"
        untracked_digest: "absent"
      - path: "apps/app/src/agenda/ui.tsx"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:415eb6cbac2dbfe377a0d29504eb29ac11cd1f25599873ee5e15b9c02ac786d8"
        index_digest: "sha256:415eb6cbac2dbfe377a0d29504eb29ac11cd1f25599873ee5e15b9c02ac786d8"
        worktree_digest: "sha256:415eb6cbac2dbfe377a0d29504eb29ac11cd1f25599873ee5e15b9c02ac786d8"
        untracked_digest: "absent"
      - path: "apps/app/src/app/(tabs)/_layout.tsx"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:ed4fa1c4d03e4eb105df42d11a96c66fd3f1a59f04320b4583985c092c42e7e1"
        index_digest: "sha256:ed4fa1c4d03e4eb105df42d11a96c66fd3f1a59f04320b4583985c092c42e7e1"
        worktree_digest: "sha256:ed4fa1c4d03e4eb105df42d11a96c66fd3f1a59f04320b4583985c092c42e7e1"
        untracked_digest: "absent"
      - path: "apps/app/src/app/(tabs)/mapa.tsx"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:112c7a125dd800fe8d87d68358b4626ffcdc490396dd1945405b910db9c5db4b"
        index_digest: "sha256:112c7a125dd800fe8d87d68358b4626ffcdc490396dd1945405b910db9c5db4b"
        worktree_digest: "sha256:112c7a125dd800fe8d87d68358b4626ffcdc490396dd1945405b910db9c5db4b"
        untracked_digest: "absent"
      - path: "apps/painel/package.json"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:a2881599e6eef4ed4dab96cbcc0248e6f3702a6025a0b01b4f7ac3430f88f351"
        index_digest: "sha256:a2881599e6eef4ed4dab96cbcc0248e6f3702a6025a0b01b4f7ac3430f88f351"
        worktree_digest: "sha256:a2881599e6eef4ed4dab96cbcc0248e6f3702a6025a0b01b4f7ac3430f88f351"
        untracked_digest: "absent"
      - path: "apps/painel/src/app.tsx"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:35c3796171c0fc85a8e17e74f7f2c25523f29d9742e17d996bec25c5de75c3ad"
        index_digest: "sha256:35c3796171c0fc85a8e17e74f7f2c25523f29d9742e17d996bec25c5de75c3ad"
        worktree_digest: "sha256:35c3796171c0fc85a8e17e74f7f2c25523f29d9742e17d996bec25c5de75c3ad"
        untracked_digest: "absent"
      - path: "apps/painel/src/authProvider.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:699d26cad5433a94ff2a22582a25adb64103b0a6165a9d4d8bc2a285c8594792"
        index_digest: "sha256:699d26cad5433a94ff2a22582a25adb64103b0a6165a9d4d8bc2a285c8594792"
        worktree_digest: "sha256:699d26cad5433a94ff2a22582a25adb64103b0a6165a9d4d8bc2a285c8594792"
        untracked_digest: "absent"
      - path: "apps/painel/src/dataProvider.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:9307699541701df5fd1cc714d690c989be27d58344ea0b6657d08c1568f18e88"
        index_digest: "sha256:9307699541701df5fd1cc714d690c989be27d58344ea0b6657d08c1568f18e88"
        worktree_digest: "sha256:9307699541701df5fd1cc714d690c989be27d58344ea0b6657d08c1568f18e88"
        untracked_digest: "absent"
      - path: "apps/painel/src/eventos/acoes.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:e1e2651ff08d71da38ec72b6688ed988cba67302ff35ef04adacd4ce5e534dc0"
        index_digest: "sha256:e1e2651ff08d71da38ec72b6688ed988cba67302ff35ef04adacd4ce5e534dc0"
        worktree_digest: "sha256:e1e2651ff08d71da38ec72b6688ed988cba67302ff35ef04adacd4ce5e534dc0"
        untracked_digest: "absent"
      - path: "apps/painel/src/supabaseClient.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:e85cbf21c420ded51cd7ca4346e1817740a8e1e3ba79d1eed3f7ac9f69d73aa1"
        index_digest: "sha256:e85cbf21c420ded51cd7ca4346e1817740a8e1e3ba79d1eed3f7ac9f69d73aa1"
        worktree_digest: "sha256:e85cbf21c420ded51cd7ca4346e1817740a8e1e3ba79d1eed3f7ac9f69d73aa1"
        untracked_digest: "absent"
      - path: "deploy/README.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:b3ddc796c43b842968ee96f226fa98469a873892fd2d25c94f40d9861db96561"
        index_digest: "sha256:b3ddc796c43b842968ee96f226fa98469a873892fd2d25c94f40d9861db96561"
        worktree_digest: "sha256:b3ddc796c43b842968ee96f226fa98469a873892fd2d25c94f40d9861db96561"
        untracked_digest: "absent"
      - path: "docs/ONTOLOGIA-E-FLUXO.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:c9d63c708589da385ef3e70dbd8a4c9ccf60ad13158c2c0cd751da5cd1cb75ca"
        index_digest: "sha256:c9d63c708589da385ef3e70dbd8a4c9ccf60ad13158c2c0cd751da5cd1cb75ca"
        worktree_digest: "sha256:c9d63c708589da385ef3e70dbd8a4c9ccf60ad13158c2c0cd751da5cd1cb75ca"
        untracked_digest: "absent"
      - path: "docs/PLANO-UNIFICADO-2026-11-16.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:726b53ddc4166bb8fd148517ff901bd0486df9c076998a28008fa46563613424"
        index_digest: "sha256:726b53ddc4166bb8fd148517ff901bd0486df9c076998a28008fa46563613424"
        worktree_digest: "sha256:726b53ddc4166bb8fd148517ff901bd0486df9c076998a28008fa46563613424"
        untracked_digest: "absent"
      - path: "docs/README.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:4ffd7fe86a0a1a0a6811e10599f21c16d58f8a684d5f78fe24bfd043698a1114"
        index_digest: "sha256:4ffd7fe86a0a1a0a6811e10599f21c16d58f8a684d5f78fe24bfd043698a1114"
        worktree_digest: "sha256:4ffd7fe86a0a1a0a6811e10599f21c16d58f8a684d5f78fe24bfd043698a1114"
        untracked_digest: "absent"
      - path: "docs/ROADMAP.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:026f9a8510a3f5d8d674316d2e6dccaf9a360e1df4b128faa0b13671619de38d"
        index_digest: "sha256:026f9a8510a3f5d8d674316d2e6dccaf9a360e1df4b128faa0b13671619de38d"
        worktree_digest: "sha256:026f9a8510a3f5d8d674316d2e6dccaf9a360e1df4b128faa0b13671619de38d"
        untracked_digest: "absent"
      - path: "docs/adr/0000-modelo.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:6882c5bb04286ba45aee699e4d6ba7f1a9c46517d7b6357a4fa8e47e2d9518d8"
        index_digest: "sha256:6882c5bb04286ba45aee699e4d6ba7f1a9c46517d7b6357a4fa8e47e2d9518d8"
        worktree_digest: "sha256:6882c5bb04286ba45aee699e4d6ba7f1a9c46517d7b6357a4fa8e47e2d9518d8"
        untracked_digest: "absent"
      - path: "docs/adr/0001-divergencias-plano-docs-2026-11.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:942a25cc7ec1a490d5defa3e7dec0e530ffb3804bf66cec6cf3d47327d7f7f7e"
        index_digest: "sha256:942a25cc7ec1a490d5defa3e7dec0e530ffb3804bf66cec6cf3d47327d7f7f7e"
        worktree_digest: "sha256:942a25cc7ec1a490d5defa3e7dec0e530ffb3804bf66cec6cf3d47327d7f7f7e"
        untracked_digest: "absent"
      - path: "docs/adr/0004-observabilidade.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:98023790886e1e35b02fab217981f6ff13070f85e042c5aab97771f7c0765f5c"
        index_digest: "sha256:98023790886e1e35b02fab217981f6ff13070f85e042c5aab97771f7c0765f5c"
        worktree_digest: "sha256:98023790886e1e35b02fab217981f6ff13070f85e042c5aab97771f7c0765f5c"
        untracked_digest: "absent"
      - path: "docs/adr/0005-app-web.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:bac28656b240dfcd30a7c4c85274378ff84d8c65c018916952d4b532a1462687"
        index_digest: "sha256:bac28656b240dfcd30a7c4c85274378ff84d8c65c018916952d4b532a1462687"
        worktree_digest: "sha256:bac28656b240dfcd30a7c4c85274378ff84d8c65c018916952d4b532a1462687"
        untracked_digest: "absent"
      - path: "docs/adr/0006-painel.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:43abccb56faf59cc8fe946d63db89ee14c8d8079491e9caeab96038df05f9d53"
        index_digest: "sha256:43abccb56faf59cc8fe946d63db89ee14c8d8079491e9caeab96038df05f9d53"
        worktree_digest: "sha256:43abccb56faf59cc8fe946d63db89ee14c8d8079491e9caeab96038df05f9d53"
        untracked_digest: "absent"
      - path: "docs/adr/0007-importacao-da-agenda.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:6753a772e8d5f954609dbb83a67ee7586d3c04f07a874d9c11382ed9dd210eda"
        index_digest: "sha256:6753a772e8d5f954609dbb83a67ee7586d3c04f07a874d9c11382ed9dd210eda"
        worktree_digest: "sha256:6753a772e8d5f954609dbb83a67ee7586d3c04f07a874d9c11382ed9dd210eda"
        untracked_digest: "absent"
      - path: "docs/adr/0008-plataforma-unificada.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:7f330643aca584c55632f784ac52cf65414b8cfee84be56ac7854a5c94be4b28"
        index_digest: "sha256:7f330643aca584c55632f784ac52cf65414b8cfee84be56ac7854a5c94be4b28"
        worktree_digest: "sha256:7f330643aca584c55632f784ac52cf65414b8cfee84be56ac7854a5c94be4b28"
        untracked_digest: "absent"
      - path: "docs/adr/0009-ecossistema-institucional.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:9277475a16214a4de92a7ccd67232acacb87b4785869900bbdb0ada743608bba"
        index_digest: "sha256:9277475a16214a4de92a7ccd67232acacb87b4785869900bbdb0ada743608bba"
        worktree_digest: "sha256:9277475a16214a4de92a7ccd67232acacb87b4785869900bbdb0ada743608bba"
        untracked_digest: "absent"
      - path: "docs/adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:3d86e10c395dc4a9346262de2ff449da26944f6e7d49538921851c82d78c0b76"
        index_digest: "sha256:3d86e10c395dc4a9346262de2ff449da26944f6e7d49538921851c82d78c0b76"
        worktree_digest: "sha256:3d86e10c395dc4a9346262de2ff449da26944f6e7d49538921851c82d78c0b76"
        untracked_digest: "absent"
      - path: "docs/evidencias/mapas-tec-br-smoke-t1.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:801aafa0316e22aa4f02a3dd6b21d4aac392e5dc46f902842302a7a111e350fd"
        index_digest: "sha256:801aafa0316e22aa4f02a3dd6b21d4aac392e5dc46f902842302a7a111e350fd"
        worktree_digest: "sha256:801aafa0316e22aa4f02a3dd6b21d4aac392e5dc46f902842302a7a111e350fd"
        untracked_digest: "absent"
      - path: "docs/plans/2026-12-12-plano-fontes-oficiais-e-procedencia.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:a8456820bf89a4ca769981c7b3866aafbc7f58da0fec0de4ef7e931dbcade3a8"
        index_digest: "sha256:a8456820bf89a4ca769981c7b3866aafbc7f58da0fec0de4ef7e931dbcade3a8"
        worktree_digest: "sha256:a8456820bf89a4ca769981c7b3866aafbc7f58da0fec0de4ef7e931dbcade3a8"
        untracked_digest: "absent"
      - path: "docs/plans/2026-12-12-plano-mapas-tec-br-fila-e-destaque.md"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:6f1b2816d59b80d412180ec27024dc614b86b4ee89fae5f2dec15a88fdf4a0da"
        index_digest: "sha256:6f1b2816d59b80d412180ec27024dc614b86b4ee89fae5f2dec15a88fdf4a0da"
        worktree_digest: "sha256:6f1b2816d59b80d412180ec27024dc614b86b4ee89fae5f2dec15a88fdf4a0da"
        untracked_digest: "absent"
      - path: "package.json"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:7488b6c304fb9bb11a2185abc4742e713351f7770b18a5fc39cc4de576bbf543"
        index_digest: "sha256:7488b6c304fb9bb11a2185abc4742e713351f7770b18a5fc39cc4de576bbf543"
        worktree_digest: "sha256:7488b6c304fb9bb11a2185abc4742e713351f7770b18a5fc39cc4de576bbf543"
        untracked_digest: "absent"
      - path: "packages/compat-csv/src/index.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:752af254cb4ba77b738633ef6f488858aa3fd7a3a02faba5e86d03ee7d63e141"
        index_digest: "sha256:752af254cb4ba77b738633ef6f488858aa3fd7a3a02faba5e86d03ee7d63e141"
        worktree_digest: "sha256:752af254cb4ba77b738633ef6f488858aa3fd7a3a02faba5e86d03ee7d63e141"
        untracked_digest: "absent"
      - path: "packages/ui-native/src/Collection.tsx"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:90604af272e592be722bac8988c281447e89462a9407bd15507d8817b9c14a0b"
        index_digest: "sha256:90604af272e592be722bac8988c281447e89462a9407bd15507d8817b9c14a0b"
        worktree_digest: "sha256:90604af272e592be722bac8988c281447e89462a9407bd15507d8817b9c14a0b"
        untracked_digest: "absent"
      - path: "skaffold.yaml"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:6aace018d2e330b1e8681de9e67e57527bc5c8cabf9993839fa54ce99af031c9"
        index_digest: "sha256:6aace018d2e330b1e8681de9e67e57527bc5c8cabf9993839fa54ce99af031c9"
        worktree_digest: "sha256:6aace018d2e330b1e8681de9e67e57527bc5c8cabf9993839fa54ce99af031c9"
        untracked_digest: "absent"
      - path: "supabase/functions/instancias-oficiais/index.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:b37fa7bbedf97ae0ee8a5957a0a7b1e534ed5b00b791ea3a97f723107876e283"
        index_digest: "sha256:b37fa7bbedf97ae0ee8a5957a0a7b1e534ed5b00b791ea3a97f723107876e283"
        worktree_digest: "sha256:b37fa7bbedf97ae0ee8a5957a0a7b1e534ed5b00b791ea3a97f723107876e283"
        untracked_digest: "absent"
      - path: "supabase/migrations/20261120000300_instancias_e_cobertura_integral.sql"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:74b474bfc62af9ee189e96bc14621268b746925d1f8e71044503dfbab2e1eda3"
        index_digest: "sha256:74b474bfc62af9ee189e96bc14621268b746925d1f8e71044503dfbab2e1eda3"
        worktree_digest: "sha256:74b474bfc62af9ee189e96bc14621268b746925d1f8e71044503dfbab2e1eda3"
        untracked_digest: "absent"
      - path: "supabase/migrations/20261120000400_carnaval_interacoes_e_avisos.sql"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:2f4c6dce107de072320854cb6ba55b873a4c3ba07b189f80a3ce66fb2f821fc1"
        index_digest: "sha256:2f4c6dce107de072320854cb6ba55b873a4c3ba07b189f80a3ce66fb2f821fc1"
        worktree_digest: "sha256:2f4c6dce107de072320854cb6ba55b873a4c3ba07b189f80a3ce66fb2f821fc1"
        untracked_digest: "absent"
      - path: "supabase/migrations/20261212000200_fontes_oficiais_no_catalogo.sql"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:53a6479c36ccdb14d5f719fbff7bd0218f429501cec1fc639f54a1efffbb08ea"
        index_digest: "sha256:53a6479c36ccdb14d5f719fbff7bd0218f429501cec1fc639f54a1efffbb08ea"
        worktree_digest: "sha256:53a6479c36ccdb14d5f719fbff7bd0218f429501cec1fc639f54a1efffbb08ea"
        untracked_digest: "absent"
      - path: "supabase/migrations/20261212000400_destaque_do_evento.sql"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:a443b794a214bae05ee3f9e63b4fe97426d934a1d9a93926a3c1ccb27acd1c37"
        index_digest: "sha256:a443b794a214bae05ee3f9e63b4fe97426d934a1d9a93926a3c1ccb27acd1c37"
        worktree_digest: "sha256:a443b794a214bae05ee3f9e63b4fe97426d934a1d9a93926a3c1ccb27acd1c37"
        untracked_digest: "absent"
      - path: "supabase/migrations/20261212000500_ativar_fontes_oficiais.sql"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:1a9b354f8e381bab4fa34d2715ce9ff5ef57952a28627a76db90319eece9d68a"
        index_digest: "sha256:1a9b354f8e381bab4fa34d2715ce9ff5ef57952a28627a76db90319eece9d68a"
        worktree_digest: "sha256:1a9b354f8e381bab4fa34d2715ce9ff5ef57952a28627a76db90319eece9d68a"
        untracked_digest: "absent"
      - path: "workers/coleta/src/importar.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:031c5047d904a80f67e9c93886f412c9b8ff5a075f034eb3c942f0d4ba4d2fb9"
        index_digest: "sha256:031c5047d904a80f67e9c93886f412c9b8ff5a075f034eb3c942f0d4ba4d2fb9"
        worktree_digest: "sha256:031c5047d904a80f67e9c93886f412c9b8ff5a075f034eb3c942f0d4ba4d2fb9"
        untracked_digest: "absent"
      - path: "workers/coleta/src/procedencia.ts"
        object_kind:
          head: "regular"
          index: "regular"
          worktree: "regular"
          untracked: "absent"
        state: "clean"
        rename_from: null
        rename_to: null
        head_digest: "sha256:2b3f1fdfee7159093f56c7b8383310637f39919f1f7e71199164e7fa888f3757"
        index_digest: "sha256:2b3f1fdfee7159093f56c7b8383310637f39919f1f7e71199164e7fa888f3757"
        worktree_digest: "sha256:2b3f1fdfee7159093f56c7b8383310637f39919f1f7e71199164e7fa888f3757"
        untracked_digest: "absent"

  primary_symbols:
    - symbol: "procedenciaDe"
      file: "workers/coleta/src/procedencia.ts"
      lines: "71-95"
      role: "Regra viva da 2a rodada do ADR-0010 (rótulo único Mapas Tec BR) com CONFIG hardcoded."
    - symbol: "destaqueDe"
      file: "workers/coleta/src/procedencia.ts"
      lines: "98-107"
      role: "Agenda de destaque por fonte (20261212000400), ausente do texto atual do ADR-0010."
    - symbol: "criarOperacaoInstancias"
      file: "workers/coleta/src/instancias.ts"
      lines: "46-206"
      role: "Núcleo consumido pela única Edge Function Deno ativa, contradizendo ADR-0007 e ADR-0008 item 7."
    - symbol: "criarAuthProvider"
      file: "apps/painel/src/authProvider.ts"
      lines: "13-81"
      role: "Login OTP + consumo de link mágico já implementados (ADR-0008 item 6); logs de diagnóstico removidos em 9456bfe."
    - symbol: "buscarAgenda"
      file: "apps/app/src/agenda/dados.ts"
      lines: "389-426"
      role: "Consumo público de procedencia/destaque com fallback defensivo de schema (ADR-0010)."

  related_symbols:
    - symbol: "normalizar"
      relationship: "CALLS procedenciaDe, destaqueDe"
      relevance: "Liga procedência/destaque ao importador Node e à Edge Function Deno (workers/coleta/src/mapaCultural.ts:312-454)."
    - symbol: "importar"
      relationship: "CALLS normalizar"
      relevance: "Trata o WAF 403 do MinC como ignorada com exit 0 (workers/coleta/src/importar.ts:41-57)."
    - symbol: "gerarExportacaoMapas"
      relationship: "RPC SQL (não Edge Function)"
      relevance: "Prova que ADR-0008 item 7 foi resolvido em SQL + @farol/compat-csv (apps/painel/src/eventos/acoes.ts:95-107)."
    - symbol: "buscarAvisosPublicos"
      relationship: "READS public.avisos_publicos"
      relevance: "Base do ADR-0012 proposto (apps/app/src/agenda/interacoes.ts:39-54)."
    - symbol: "Collection"
      relationship: "Wrapper provisório de lista"
      relevance: "Mantém explícita a pendência do ADR-0002 (packages/ui-native/src/Collection.tsx:4)."

  execution_path:
    - "Auditoria ADR-0001..0010 contra código, migrações 20261120000300..20261212000500, workflows, planos de 12/12 e evidência do smoke T1 de 13/12."
    - "Adendos datados e correções de status nos ADRs 0001, 0004, 0005, 0007, 0008, 0009 e 0010, preservando o texto original."
    - "Criação de ADR-0011 e ADR-0012 em Status: Proposto."
    - "Sincronização de docs/ONTOLOGIA-E-FLUXO.md, docs/README.md, docs/ROADMAP.md e (se autorizado) AGENTS.md."
    - "Verificação com pnpm biome ci ., pnpm turbo run typecheck test, pnpm run check:tooling e auditoria de links/diff."

  pdg_constraints: []

  architectural_patterns:
    - pattern: "ADR append-only com supersessão explícita"
      example_location: "docs/adr/0006-painel.md (L3) e docs/adr/0000-modelo.md"
      usage_guidance: "Nunca apagar decisão passada; ajustar Status e inserir bloco datado de Revisão/Adendo apontando o sucessor."
    - pattern: "Direção aceita separada de gate humano"
      example_location: "docs/adr/0009-ecossistema-institucional.md (L48-55) e docs/adr/0010 (L85-88)"
      usage_guidance: "Escolha sem decisão humana (observabilidade multi-superfície, aposentadoria de infra/k8s/) entra como Status: Proposto com alternativas explícitas."

  files_to_modify:
    - file: "docs/adr/0001-divergencias-plano-docs-2026-11.md"
      symbols: ["Status"]
      intended_change: "Nota de caráter histórico da Fase 0 e desfecho de V20, V22 e V24."
    - file: "docs/adr/0004-observabilidade.md"
      symbols: ["Status", "Consequências"]
      intended_change: "Acionar o gatilho de revisão (painel e Edge Function existem) e encaminhar a decisão multi-superfície ao ADR-0011."
    - file: "docs/adr/0005-app-web.md"
      symbols: ["Status", "Consequências"]
      intended_change: "Registrar execução web concluída (S0.7-S0.8, farol.app.br) e referenciar ADR-0011."
    - file: "docs/adr/0007-importacao-da-agenda.md"
      symbols: ["Status", "Decisores", "Revisão"]
      intended_change: "Status para Aceito (histórico do piloto Ceará) e revisão 2026-12-13 com ADR-0010, matriz e Edge Function."
    - file: "docs/adr/0008-plataforma-unificada.md"
      symbols: ["Status", "Decisão", "Consequências", "Gates"]
      intended_change: "Revisão 2026-12-13: D6/Auth/CSV-em-SQL implementados, congelamento ADR-0010 D7 e Edge Function real."
    - file: "docs/adr/0009-ecossistema-institucional.md"
      symbols: ["Referências", "Relação com decisões anteriores"]
      intended_change: "Referenciar ADR-0010 e ADR-0012, atualizar estado da Funarte e corrigir ponteiro do guard do ADR-0007."
    - file: "docs/adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md"
      symbols:
        [
          "Status",
          "D3",
          "Adendo 2026-12-13",
          "Limites de autorização",
          "Pendências",
        ]
      intended_change: "Rótulo único Mapas Tec BR, eventos.destaque, smoke T1 (contrato form-urlencoded), ativação 20261212000500, WAF 403 e tensões CONFIG/U3.5."
    - file: "docs/adr/0011-execucao-web-edge-hospedagem-observabilidade.md"
      symbols: ["Novo documento"]
      intended_change: "ADR Proposto com runtime web, Edge Function instancias-oficiais, reconciliação deploy/ vs infra/k8s/ e observabilidade."
    - file: "docs/adr/0012-comunicacao-escuta-publica-lgpd.md"
      symbols: ["Novo documento"]
      intended_change: "ADR Proposto com avisos_publicos e telemetria anônima LGPD do Carnaval 2027 e fronteira com ADR-0009."
    - file: "docs/ONTOLOGIA-E-FLUXO.md"
      symbols: ["§3 L55", "§6 L108"]
      intended_change: "Snapshot autorizado para as fontes full-coverage ativas do catálogo, não só mapa-cultural-ce; nota da Funarte atualizada."
    - file: "docs/README.md"
      symbols: ["Vigência", "Vigente", "Lacunas conhecidas"]
      intended_change: "Atualizar data/commit e indexar ADR-0010, ADR-0011 e ADR-0012, mantendo ADR-0002/0003 como lacunas."
    - file: "docs/ROADMAP.md"
      symbols: ["§3"]
      intended_change: "Referenciar ADR-0011/0012 e a ativação das três fontes oficiais."
    - file: "AGENTS.md"
      symbols: ["Decisões vigentes", "Estrutura do monorepo"]
      intended_change: "Condicional à autorização: adicionar ADR-0010 e ponteiros novos."

  tests:
    - file: "verificação documental (CLI/rg)"
      scenarios:
        - "Links relativos em docs/adr/*.md, docs/README.md, docs/ONTOLOGIA-E-FLUXO.md e docs/ROADMAP.md -> todos os destinos existem."
        - "Cabeçalhos de docs/adr/0001..0012 -> nenhum Status Proposto com Decisores em branco para decisão já implementada."
        - 'rg por "somente .mapa-cultural-ce", "503 no available server" sem adendo e "exceção Edge" sem supersessão -> zero ocorrências remanescentes.'
        - "git diff --name-only -> apenas docs/ (e AGENTS.md se autorizado), nunca ddd.webp."

  verification_commands:
    - "pnpm biome ci ."
    - "pnpm turbo run typecheck test"
    - "pnpm run check:tooling"

  risks:
    - "Reescrever parágrafos históricos em vez de acrescentar revisões/adendos datados."
    - "Promover ADR-0011 ou ADR-0012 a Aceito sem decisão humana explícita."
    - "Editar AGENTS.md sem confirmação (docs/PLANO-UNIFICADO-2026-11-16.md L48)."
    - "Incluir ddd.webp (untracked na raiz) no commit da revisão."
    - "HEAD avançou 2x durante o planejamento: reexecutar o snapshot se novos commits tocarem workers/coleta, apps/painel ou docs/."

  assumptions:
    - "Confirmar se AGENTS.md entra neste PR ou em PR separado (verificar autorização antes de editar)."
    - "Confirmar que ADR-0011 e ADR-0012 abrem como Status: Proposto (verificar com o usuário antes de promover a Aceito)."
    - "Confirmar que ADR-0002 (lista) e ADR-0003 (mapa) continuam sem arquivo até haver medição real (verificar docs/relatorios/portao-0.md)."
    - "Confirmar se o encerramento da pendência 1 do ADR-0010 cobre também T4/T6 ou só a verificação da API (ver docs/evidencias/mapas-tec-br-smoke-t1.md)."

  open_questions:
    - "Observabilidade fora do app (ADR-0004 -> ADR-0011): logs estruturados + Expo Observe, ou ferramenta dedicada para painel, Edge Function e workers?"
    - "Hospedagem (ADR-0011): arquivar infra/k8s/ e manter coleta.yml no GitHub Actions, ou reintegrar o CronJob do worker no skaffold.yaml?"
    - "ADR-0001 V24: formalizar Vitest como executor de testes do apps/app ou manter provisório até a trilha de testes nativos?"
    - "Prioridade dos refactors adiados: mover CONFIG de procedencia.ts para catálogo SQL e evoluir identidade (fonte, id_externo) -> (base, tipo, id) (U3.5)."

  avoid:
    - "Do not repeat full repository discovery"
    - "Do not replace established patterns without evidence"
    - "Não alterar código, migrações SQL ou workflows neste plano documental"
    - "Não apagar nem reescrever o texto histórico original dos ADRs"
    - "Não fabricar medições para fechar ADR-0002 ou ADR-0003"
    - "Não declarar backup do mapas.tec.br, allowlist do MinC ou fila D2 como resolvidos"
    - "Não commitar ddd.webp"
```

## 12. Assumptions and Open Questions

### Premissas a reconfirmar (`[assumed]`)

1. **Escopo de `AGENTS.md`:** o plano unificado (L48) exige autorização explícita; mantido como passo condicional.
2. **Status dos novos ADRs:** 0011 e 0012 nascem `Proposto` — registram fatos implementados, mas deixam em aberto o que ainda não foi decidido por humano.
3. **ADR-0002/0003:** não criados agora, porque a skill `farol-performance` exige medição real (F0-10/F0-11) antes de fechar lista e mapa.

### Perguntas abertas para decisão humana

1. **Observabilidade multi-superfície (ADR-0004 → ADR-0011):** o que cobre `apps/painel`, `instancias-oficiais` e `workers/*`, e quando entra o Expo Observe no `apps/app`?
2. **Reconciliação `deploy/` × `infra/k8s/` (ADR-0011):** arquivar o spike e manter `coleta.yml` no GitHub Actions, ou unificar o CronJob no `skaffold.yaml`?
3. **Executor de testes do app (ADR-0001 V24):** formalizar Vitest ou manter provisório?
4. **Pendências institucionais (ADR-0009/0010):** confirmação formal do MinC sobre a base `mapas-minc` + allowlist do user-agent contra o WAF 403; política de revalidação/retirada (U1.5).

### Follow-ups de código explicitamente adiados _(fora do escopo desta revisão)_

- **Tensão 3 — procedência/destaque em catálogo:** mover o mapa `CONFIG` de `workers/coleta/src/procedencia.ts` para configuração em `public.instancias_oficiais` quando novas instâncias exigirem regra dinâmica (hoje cada rótulo novo exige deploy do worker).
- **Tensão 2 — identidade plena (U3.5):** evolução aditiva de `(fonte, id_externo)` para `(base, tipo_entidade, id)`, preservando os favoritos `fonte:id_externo`.
- **Tensão 4 — fila D2 do `mapas.tec.br`:** T0 (backup Longhorn, adiado), T4 (cliente de enfileiramento em `workers/sympla` com o contrato `form-urlencoded` descoberto no smoke T1) e T6 (ativação após o primeiro evento publicado).
- **Tensão 1 — legado congelado:** manter `public.events`, curadoria e CSV congelados (ADR-0010 D7) até a fila D2 operar e haver decisão explícita de arquivamento/migração histórica.

## 13. Definition of Done

- [ ] Os 7 ADRs com drift (`0001`, `0004`, `0005`, `0007`, `0008`, `0009`, `0010`) atualizados com `Status` coerente e adendos datados, sem destruir o texto original.
- [ ] `docs/adr/0011-execucao-web-edge-hospedagem-observabilidade.md` e `docs/adr/0012-comunicacao-escuta-publica-lgpd.md` criados em `Status: Proposto`, no formato de `docs/adr/0000-modelo.md`.
- [ ] `docs/ONTOLOGIA-E-FLUXO.md` (L55, L108), `docs/README.md` e `docs/ROADMAP.md` sincronizados, sem contradição factual nem link quebrado (`AGENTS.md` só se autorizado).
- [ ] `pnpm biome ci .`, `pnpm turbo run typecheck test` e `pnpm run check:tooling` com exit 0.
- [ ] `git diff --name-only` contém apenas os documentos do §10 e não inclui `ddd.webp`.
