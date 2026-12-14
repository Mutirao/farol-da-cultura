# ADR-0011: Execução web, função de borda, hospedagem e observabilidade

- **Status:** Proposto. Os itens 1–3 **registram o que já existe e está em produção** (decisão de fato, trazida para um ADR porque hoje contradiz ADRs antigos); o item 4 é uma **escolha ainda não tomada** e precisa de decisão humana.
- **Data:** 2026-12-13
- **Decisores:** _______________________ (pendente para o item 4; itens 1–3 pedem só a confirmação do registro)
- **Requisitos:** OPS-02, OPS-03, OPS-05; U8 do [plano unificado](../PLANO-UNIFICADO-2026-11-16.md)
- **Referências:** [ADR-0004](0004-observabilidade.md), [ADR-0005](0005-app-web.md), [ADR-0007](0007-importacao-da-agenda.md), [ADR-0008](0008-plataforma-unificada.md), [ADR-0009](0009-ecossistema-institucional.md), [ADR-0010](0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md), [`deploy/README.md`](../../deploy/README.md).

## Contexto

Entre 11/2026 e 12/2026 quatro decisões arquiteturais foram tomadas na prática,
dentro de tarefas de implementação, sem ADR próprio. Três delas hoje
**contradizem** o texto de ADRs anteriores, e a quarta é uma lacuna que o
ADR-0004 mandava reabrir. Medido no repositório em 2026-12-13:

| Fato no repositório                                                                                                                                                                                                                                   | ADR que diz outra coisa                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `apps/app/app.config.ts` tem `platforms: ['ios', 'android', 'web']` e `web: { output: 'single' }`; `NativeTabs` roda na web; favoritos têm implementação web (`localStorage`)                                                                         | ADR-0005: "`apps/app` continua mobile-only"; "uma tarefa futura abre um ADR de execução"                                    |
| A exportação CSV é SQL puro (`gerar_exportacao_mapas`, `baixar_exportacao_csv`) com paridade SHA-256 contra `@farol/compat-csv`; a única função de borda é `supabase/functions/instancias-oficiais`                                                   | ADR-0008 item 7: "a única exceção Edge proposta é exportações"; ADR-0007: "um runtime Deno que o repositório ainda não tem" |
| `deploy/` serve painel **e** app web numa imagem nginx única (`farol.app.br`, `painel.farol.app.br`), publicada por `.github/workflows/imagem-web.yml` e aplicada por GitOps; `infra/k8s/` é um spike anterior, não referenciado pelo `skaffold.yaml` | Nenhum ADR; a reconciliação está listada como melhoria pendente em `docs/ROADMAP.md` §4 e no `deploy/README.md`             |
| Painel, função de borda e workers existem e não têm observabilidade; o app também não (nenhum pacote do Expo Observe em `apps/app/package.json`)                                                                                                      | ADR-0004: decisão limitada ao app, com instrução explícita de revisar quando painel/Edge existissem                         |

O custo de manter isso sem ADR é concreto: a função de borda é hoje o **único**
caminho que sincroniza a Rede das Artes (o WAF do domínio do MinC responde 403
ao cliente Node), e nenhum documento de decisão registra isso.

## Decisão

**D1. Runtime web público (fecha a pendência do ADR-0005).** O aplicativo web é
o mesmo código do nativo, exportado por Expo Router como SPA
(`output: "single"`, fallback no nginx), mantendo a camada universal do Expo —
inclusive `NativeTabs` no navegador. Quando um recurso não tem equivalente
universal, a resposta é **uma implementação por plataforma atrás da mesma
interface**, nunca uma biblioteca de terceiros: favoritos são
`expo-file-system` no aparelho e `localStorage` (`farol:favoritos-v1`) na web,
com o mesmo contrato e o mesmo schema de validação. O princípio "máximo nativo
no Expo" do ADR-0005 permanece e foi cumprido.

**D2. Função de borda: exceção nominal, não categoria.** A exportação CSV
**não** usa função de borda — ficou em SQL, com o renderer TypeScript
caracterizado por paridade de bytes. Isso supera o item 7 do ADR-0008. A única
função de borda autorizada no repositório é
`supabase/functions/instancias-oficiais`, que existe por um motivo que nenhuma
outra camada resolve: ela reaproveita `workers/coleta` para dar ao curador
**prévia e sincronização manual por instância** a partir do painel, autorizada
por `current_curator()` (nunca `service_role` no navegador) e, por rodar em
Deno, é hoje o único caminho aceito pelo WAF do domínio do MinC. Uma função de
borda nova exige ADR próprio.

**D3. Hospedagem: um artefato, dois hosts; `infra/k8s/` é histórico.**
`deploy/Dockerfile` + `deploy/k8s/` + `skaffold.yaml` +
`.github/workflows/imagem-web.yml` são o caminho de produção (k3s, Cloudflare
Tunnel, `farol.app.br` e `painel.farol.app.br`). `pnpm web:publicar` (EAS
Hosting) permanece como via alternativa verificada do mesmo export, usada
enquanto o gate humano de domínio/TLS não fecha. O worker de coleta **não** é
hospedado: roda no GitHub Actions (`coleta.yml`), inerte até
`COLETA_ATIVA=true`. O spike `infra/k8s/` (painel sozinho + CronJob do worker)
não é referenciado pelo `skaffold.yaml` e fica como referência histórica.
_Decisão pendente:_ arquivar `infra/k8s/` de vez ou reintegrar o CronJob do
worker num `skaffold.yaml` de múltiplos artefatos.

**D4. Observabilidade multi-superfície — EM ABERTO.** O ADR-0004 decidiu Expo
Observe para o app e mandou revisitar quando painel e funções de borda
existissem. Eles existem. As opções, sem escolha feita aqui:

| Opção                                                                                                                                  | Cobre                                                                                     | Custo/risco                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Expo Observe no app + logs estruturados nas demais superfícies**                                                                  | app com crash/performance; painel, borda e workers só por log (Supabase Logs, log do job) | Mais barato e coerente com "máximo nativo no Expo"; sem alerta, sem correlação entre superfícies, diagnóstico continua reativo                                    |
| **B. Expo Observe no app + uma ferramenta de erros para web/borda/worker** (Sentry, GlitchTig/GlitchTip ou equivalente auto-hospedado) | as quatro superfícies                                                                     | Dois painéis; dependência de terceiro fora do Expo (motivo pelo qual o Sentry foi recusado no ADR-0004); se auto-hospedado, mais um serviço no cluster sem backup |
| **C. OpenTelemetry nas superfícies de servidor + Expo Observe no app**                                                                 | app, borda e workers; painel parcial                                                      | Padrão aberto, sem _lock-in_; maior esforço de integração e exige um coletor hospedado                                                                            |

Em qualquer opção, duas coisas valem desde já: **nada de PII em telemetria**
(mesma regra do [ADR-0012](0012-comunicacao-escuta-publica-lgpd.md)) e
**instrumentação temporária de diagnóstico não fica no código** — o episódio
dos `console.debug` do login de curador (adicionados e removidos em 12–13/12)
é o precedente.

## Consequências

- O ADR-0005 deixa de ser citado como "web fora de escopo" e o ADR-0008 deixa
  de prometer uma função de borda para CSV que não existe.
- A dependência da função de borda vira explícita: enquanto o allowlist do
  user-agent junto ao MinC não sair, **derrubar `instancias-oficiais` derruba a
  sincronização da Rede das Artes**, mesmo com o cron do GitHub saudável.
- A web herda o ciclo de deploy do painel (imagem única): uma correção só no app
  web republica os dois hosts.
- Enquanto D4 não for decidida, o produto segue sem alerta automático em
  qualquer superfície — risco aceito e registrado, não resolvido.
- `infra/k8s/` continua no repositório sem uso ativo: custo de leitura para quem
  chega, até a decisão de arquivamento.

## Alternativas consideradas

- **Dois artefatos de hospedagem (painel e app web separados):** não escolhida —
  dobraria pipeline e manifests para servir dois diretórios estáticos.
- **EAS Hosting como caminho único:** não escolhida — o painel já vive no
  cluster, e manter duas hospedagens por produto é mais custo que ganho;
  permanece como via alternativa verificada.
- **Função de borda para a exportação CSV (ADR-0008 item 7):** superada pela
  implementação em SQL, que entrega transação única, bytes imutáveis e
  idempotência por `run_key` sem runtime extra.
- **Biblioteca de UI web dedicada para o app:** não escolhida — contraria o
  princípio do ADR-0005; implementações `.web.ts` atrás da mesma interface
  resolveram os casos sem equivalente universal.

## Limites de autorização

Este ADR **não** autoriza compra ou contratação de ferramenta de
observabilidade, deploy, mudança de DNS/TLS, remoção de `infra/k8s/`, nem a
criação de novas funções de borda. Os itens 1–3 descrevem o que já existe; o
item 4 continua uma pergunta aberta até decisão humana.
