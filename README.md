# Farol da Cultura

Ecossistema de informações culturais apoiado nas instâncias de Mapas Culturais:
aplicativo público **Android, iOS e web**, painel administrativo separado,
múltiplos scrapers/conectores, instâncias conectadas e cidades.

Mapas Culturais é a referência institucional. A coleta externa passa por
normalização, curadoria e incorporação na instância; só depois da confirmação
pela API pode alimentar a agenda pública do Farol. Supabase apoia a operação e
a projeção de leitura, sem substituir essa referência.

## Como as frentes se conectam

```text
 F2 Coleta/scrapers          F3 Painel (curador)          F4 Envio/incorporação
 redes, plataformas  ──►  coletado restrito ──► aprovar ──► exportar ──► registrar ID no Mapas
 (workers/sympla)          (Supabase, F1)        (apps/painel)                │
                                                                              ▼
                                                     Instância de Mapas Culturais (API)
                                                                              │
 F6 App público  ◄── agenda (projeção) ◄── F5 Sincronização (workers/coleta) ◄┘
 Android/iOS/web      (Supabase, F1)        + confirmação do vínculo coletado ↔ institucional

 F7 Hospedagem/operação: painel e app web no mesmo modelo; CI; agendamentos.
```

A agenda pública só recebe o que vem da API de uma instância. Scrapers e painel
nunca escrevem nela diretamente. O vocabulário está em
[ontologia e fluxo](docs/ONTOLOGIA-E-FLUXO.md).

## Estado por frente

Status medido no repositório em 20/11/2026. "Fase 0" é a fatia mais fina de
cada frente que se liga à seguinte; ver [roadmap](docs/ROADMAP.md).

| Frente                 | Onde                                 | Existe hoje                                                                                                                                                                                                                                                                                                                                                                                  | Fase 0 / P1–P3       |
| ---------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| F1 Dados               | `supabase/`                          | agenda pública com RLS, baseline legado, curadoria em lote com gate `decidedVersion`, vínculo com unicidade + `confirmar_incorporacao_destino` (sem TOCTOU), exportação/download CSV 29 col., `instancias_oficiais` + guard full-coverage, lease de coleta e `resumo_cobertura_fontes`; 14 pgTAP (357 testes)                                                                                | ok (S0.2, P2–P3)     |
| F2 Coleta/scrapers     | `workers/sympla`                     | `@farol/sympla`: parser, descoberta, transporte HTTP limitado, `robots.txt` RFC 9309, lease/gravação protegida (`registrar_coleta_com_lease`, C1.1–C1.3); tráfego vivo bloqueado por autorização humana (§12)                                                                                                                                                                                | ok (S0.3, C1.1–C1.3) |
| F3 Painel              | `apps/painel`, `packages/compat-csv` | React-admin + ra-supabase com login por código, curadoria individual/lote com gate de versão, exportação oficial CSV 29 col. (`mapas-eventos-v1`, SHA-256 validado contra SQL) + download histórico, instâncias oficiais e cobertura por fonte                                                                                                                                               | ok (S0.4, P2)        |
| F4 Envio/incorporação  | painel + RPCs                        | painel registra a incorporação com unicidade `(base, tipo_entidade, mapas_id)` e gate de versão; `workers/coleta` confere ID e conteúdo na instância via `confirmar_incorporacao_destino` (sem TOCTOU)                                                                                                                                                                                       | ok (S0.4, S0.6, P2)  |
| F5 Sincronização       | `workers/coleta`                     | importador de instâncias Mapas Culturais com `fuso`/`fonte` configuráveis, guard em `public.instancias_oficiais` (`mapa-cultural-ce` ativa) e `versao_agenda`; instância de teste em `scripts/instancia-teste`; agendamento desligado                                                                                                                                                        | ok (S0.5, P3)        |
| F6 App público         | `apps/app`                           | 5 abas (início, agenda, mapa, favoritos, perfil) na identidade visual do Figma de 12/2026: boas-vindas, início com busca/atalhos/seções, agenda com chips e folha de filtros, evento com ingresso, rotas por 4 modos e convite editável, procedência via `instancias_oficiais` (U3.4); Android, iOS e web habilitados; telas novas conferidas só no navegador (aparelho e iOS sem build, H3) | ok (S0.7, U3.4)      |
| F7 Hospedagem/operação | `.github/`, `deploy/`                | CI de lint (0 erros/0 avisos nos arquivos versionados), tipos, testes, pgTAP, export do app e e2e; imagem estática única para painel e app web; [prévia interna no k3s](deploy/README.md#prévia-interna-no-k3s), sem Ingress público                                                                                                                                                         | ok (S0.8)            |

A Fase 0 passou no teste ponta a ponta da corrente (S0.9, `pnpm e2e:esqueleto`, 7/7)
e na verificação independente (S0.10); ver
[relatório da Fase 0 por frente](docs/relatorios/fase0-frentes.md). A corrida
TOCTOU de confirmação e a unicidade `(base, tipo_entidade, mapas_id)` foram
fechadas em `20261120000200_integridade_curadoria_export.sql`. Pendências
abertas:

- `deploy/k8s/web.yaml` sem `ingressClassName` nem TLS (gate humano) e reconciliação de `deploy/` vs `infra/k8s/`;
- Localização incompleta do painel (componentes do React-admin e textos fixos remanescentes);
- Gates humanos de M1 (Supabase hospedado, permissão/selos Secult, upload key Android, ativação de `coleta.yml`).

## Documentação

Índice completo, ordem de leitura e vigência de cada arquivo: [docs/README.md](docs/README.md).

- [Roadmap](docs/ROADMAP.md): Fase 0 por frente, marcos M1–M5 e melhorias.
- [Ontologia e fluxo institucional](docs/ONTOLOGIA-E-FLUXO.md): glossário único do
  domínio, proveniência, instâncias/bases/cidades e etapas do fluxo.
- [Plano unificado](docs/PLANO-UNIFICADO-2026-11-16.md): contratos, tarefas U0–U8 e gates.
- [Plano dos crawlers](docs/plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md):
  pesquisa e etapas U2 na ordem **Sympla → Outgo → Ingresse → Bilheteria Digital**.
  Implementação e ativação estão pendentes.
- [ADR-0009](docs/adr/0009-ecossistema-institucional.md): decisões aprovadas em
  2026-11-17 e relação com os ADRs anteriores.
- [Setup da máquina](docs/setup-maquina.md): versões de Node, pnpm, eas-cli e gitleaks.

Histórico congelado, não orienta trabalho novo: [plano mobile](docs/PLANO-APP-MOBILE.md),
[Fase 0 da fundação](docs/PLANO-FASE-0-REVISADO.md) e [relatórios](docs/relatorios/portao-0.md).

## Requisitos

- Node 26 (`.nvmrc`)
- pnpm 12.18.0 (`packageManager`)
- Docker, para o Supabase local

## Comandos

```bash
pnpm install
pnpm biome ci .                    # único linter/formatter; não use `expo lint`
pnpm turbo run typecheck test
pnpm supabase start                # Supabase local
pnpm supabase test db              # pgTAP
pnpm --filter @farol/painel dev    # painel
cd apps/app && APP_VARIANT=development npx expo start --dev-client   # app
```

Cada pacote tem seu README: [app](apps/app/README.md), [painel](apps/painel/README.md),
[coleta externa](workers/sympla/README.md) e
[sincronização institucional](workers/coleta/README.md).

## Licença

[AGPL-3.0](LICENSE) (`AGPL-3.0-only`).
