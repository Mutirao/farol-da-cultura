# Plano de identidade visual — padronizar o que existe

> **Estado:** Vigente a partir de 13/12/2026. Plano de padronização visual do `apps/app` (iOS, Android e web). Não autoriza implementação: cada fase vira um PR com branch próprio, conforme `AGENTS.md`. Não é redesign de marca, não mexe no painel, não compra fonte.
> **Escopo:** `packages/tokens` (fonte única), `apps/app/src/agenda/componentes.tsx` e `ui.tsx` (primitivas), telas do `apps/app`. `apps/painel` fica fora (§8).
> **Base:** identidade do Figma de 12/2026 (Lab.Público) já aplicada ao app em E1/E2; este plano só faz o que existe falar a mesma língua.

## 1. Diagnóstico medido

A identidade chegou em pedaços: cada tela resolveu o mesmo problema do seu jeito. Números conferidos em 13/12/2026:

| Dimensão                | Medida                                                                       | Onde                                                     |
| ----------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------- |
| Tamanhos de fonte       | **12 distintos** (12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 26, 28) em 81 usos | `apps/app/src/**`                                        |
| Pesos de fonte          | **4** (400–500, 600, 700, 800) em 45 usos                                    | idem                                                     |
| Entrelinha              | **5 declarações** para 81 tamanhos → o resto usa o padrão da plataforma      | idem                                                     |
| Família tipográfica     | nenhuma declarada; `expo-font` instalado e sem uso                           | `app.config.ts`, `package.json`                          |
| Raios em uso            | 9 (6, 8, 10, 14, 18, 22, 26) + literais **28**, **11**, **22**               | `componentes.tsx`, `evento/[id].tsx`, `barraFiltros.tsx` |
| Botões                  | **3 sistemas**: `@expo/ui` `Button`, `BotaoPilula`, `Pressable` avulso       | `ui.tsx`, `componentes.tsx`, `splash.tsx`                |
| `Pressable` crus        | 21 (10 dentro de telas)                                                      | `apps/app/src/**`                                        |
| Cor de "ação"           | azul (`brandLink`) **e** teal (`primary`) na mesma tela                      | `ui.tsx:130` (spinner) vs. datas/links                   |
| Botão de filtro         | **dois visuais** para a mesma ação: amarelo na Início, azul na Agenda        | `(tabs)/index.tsx:259`, `barraFiltros.tsx:88`            |
| Cor crua fora de tokens | 7 usos de `palette.farol.*` / `palette.neutral.*` em componente              | `componentes.tsx:395-427`, `evento/[id].tsx:1129`        |

Duas gerações de marca convivem em `tokens.json`: a legada (`brand.primary #008EA3`, `brand.accent #EA5B0C`, `teal.*`, `chart-*`) e a do Figma (`farol.blue500`, `sun`, `brand-ink`, `brand-link`, `splash-*`). O app já decidiu pela segunda; o token `primary` — teal — sobrou em **um** lugar (`ActivityIndicator`).

Consequência prática: títulos de página variam entre 28 e 26, cabeçalhos de seção entre 18, 19, 20 e 22, cartões usam 17 e blocos do mesmo nível usam 19. Nada disso é escolha — é histórico.

## 2. As decisões (o sistema)

Cinco regras. Tudo o que segue deriva delas.

### 2.1 Cor — uma ação, um acento

| Papel               | Token                                            | Uso permitido                                                                                             |
| ------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Tinta               | `brandInk` (ameixa `#24032D`)                    | todo título e texto de ênfase                                                                             |
| Ação                | `brandLink` (`#2054DC` claro / `#6E9BFF` escuro) | tudo que é tocável e não é botão preenchido: datas, links, "Ver tudo", ordenar                            |
| Superfície de marca | `hero` (`#2054DC` / `#163DA6`)                   | cabeçalho azul, botão primário, chip selecionado                                                          |
| **Agora/aqui**      | `sun` (`#FEC400`) + `sunForeground`              | **um por tela**: chip "Hoje" e pino de localização. É o farol: amarelo marca tempo e lugar, não decoração |
| Gratuito            | `freeForeground` (verde)                         | só "Gratuito"                                                                                             |
| Erro/favorito       | `destructive`                                    | erro e coração preenchido. Dois trabalhos, documentados                                                   |

Regras: `teal.*`, `brand.*` e `chart-*` **não são lidos por `apps/**`** (ficam para o contrato ACE-01 e para o painel futuro); nenhum componente lê `palette.*` direto — só token semântico. O botão de filtro é **azul no fundo claro** e **branco sobre o cabeçalho azul** (mesma forma e mesmo rótulo nas três telas); amarelo é do "agora/aqui", não de abrir filtros.

### 2.2 Tipografia — 6 tamanhos, 3 pesos

Família: **system stack declarado como token por plataforma** (SF no iOS, Roboto no Android, `-apple-system`/`Segoe UI`/Roboto na web). Sem fonte licenciada, sem FOUT, sem peso extra no bundle — a personalidade vem do tratamento, não da família.

| Papel         | px / entrelinha | Peso                           | Uso                                                             |
| ------------- | --------------- | ------------------------------ | --------------------------------------------------------------- |
| `display`     | 28 / 34         | 800, tracking −0,5             | título da tela (um por tela)                                    |
| `secao`       | 22 / 28         | 800, tracking −0,2             | cabeçalho de seção da página, título de folha                   |
| `bloco`       | 18 / 24         | 800                            | título dentro de cartão/bloco, nome de espaço, data principal   |
| `corpo`       | 16 / 24         | 400                            | parágrafo, descrição, texto de campo                            |
| `apoio`       | 15 / 20         | 400 ou 600                     | metadado, data (600 em `brandLink`), rótulo de chip, "Ver tudo" |
| `legenda`     | 13 / 18         | 400                            | "Publicado por", rodapé, contagem                               |
| `sobrancelha` | 13 / 18         | 800, tracking +0,5, caixa alta | categoria acima do título — o único uso de caixa alta           |

Pesos: **400, 600, 800**. Nada de 500 nem 700: a hierarquia é dada por tamanho e cor; o peso reforça uma vez só. Botão usa `corpo` 600 — a superfície preenchida já dá o destaque.

### 2.3 Forma e espaço

Raios semânticos, cinco: **cartão 18** (`2xl`), **recorte interno 14** (`xl`), **folha 22** (`3xl`), **pílula 26** (`4xl`), **círculo `full`**. Some o literal 28/11/22.

Alturas de controle, três: **40** (chip), **52** (campo, botão md, botão de ícone quadrado), **56** (botão lg do splash e CTA). Alvo de toque mínimo 44 mantido. Espaçamento: grade de 4 via `spacing`; margem de tela 16, vão entre seções 20, padding de cartão 16, coluna máxima 760.

### 2.4 Controles — nativo onde a lista é a metáfora

- **Editorial** (Início, Mapa, Evento, Splash, folhas): `BotaoPilula`/`Botao` da marca, `Chip`, `Cartao`.
- **Lista de ajustes** (Conta): `ListSection` + `Button` de `@farol/ui-native` — o controle nativo _é_ o desenho ali (ADR-0005). Não "corrigir" depois.
- Telas não instanciam `Pressable` para virar botão: usam uma primitiva. Exceções nomeadas: `evento/[id].tsx` (tiles de ação) até migrar; `barraFiltros.tsx` (alternador de ordem).

### 2.5 Assinatura — a faixa, uma vez

A faixa geométrica é o único ornamento do app: aparece **uma vez por tela**, na costura entre o cabeçalho azul e o conteúdo. Fora dela, nenhuma forma decorativa — os círculos existem só no splash, porque lá são a marca. Se uma tela precisa de textura para não parecer vazia, o problema é a hierarquia, não a falta de enfeite.

### 2.6 Topo — o mesmo esqueleto em toda página

Toda tela começa igual: superfície `hero`, barra com a identidade à esquerda e a ação à
direita, as ferramentas da página abaixo e a faixa fechando a costura com o conteúdo.

- **Raiz (`Início`):** a identidade na barra é a logo horizontal clara; ferramentas =
  localização, busca e atalhos.
- **Abas (`Agenda`, `Mapa`, `Favoritos`, `Perfil`):** a identidade é o título da página em
  `display` branco. `Agenda` e `Mapa` levam busca e filtro para dentro do topo (mesmo campo
  branco, mesmo botão branco, chip ativo branco); `Favoritos` leva a descrição.
- **Detalhe (`Evento`, `Espaço`, `Avisos`, `Sobre`, endereço inexistente):** barra nativa
  azul, título branco e voltar; **sem faixa** — a faixa marca as páginas entre as quais se
  navega, não as que se abriram.
- Nada de título solto no conteúdo nem barra branca; a barra de status fica clara em toda
  tela com topo azul.

## 3. Fases

Cada fase é um PR. Critério sempre medido, nunca "ficou melhor".

### P0 — tokens + guarda-corpo

1. `tokens.json`: nova seção `typography` (7 papéis acima), `control` (40/52/56), `radius.full`; `schema.ts` valida (papéis fixos, pesos em {400,600,800}, tamanhos inteiros, entrelinha ≥ tamanho).
2. `render.ts`/`generate.ts`: `typography` em `dist/native.ts` (com `fontFamily` por `Platform`) e `--text-*`/`--leading-*`/`--tracking-*` em `dist/theme.css`. `theme.css` não pode ganhar seletor novo além de `@theme inline`.
3. Testes: `theme.test.ts` cobre os 7 papéis e a escala de pesos; `contrast.test.ts` soma os pares novos (`#2054DC`/branco, `#2054DC`/`#0A0A0A`, `#6E9BFF`/`#0A0A0A`, `#FEC400`/`#24032D`).
4. Teste de deriva de cor: `apps/app/test/identidade.test.ts` lê `tokens.json` e afirma que `#2054DC`, `#FDF3F1` e o fundo escuro em `public/index.html`, `public/manifest.webmanifest` e `app.config.ts` batem com a paleta.
5. Regras Biome em `tooling/biome-plugins/`: `no-raw-text-size` (`fontSize`/`fontWeight`/`lineHeight` numéricos) e `no-raw-pressable`, **como `warn`**, com lista de exceções explícita. Antes: validar se o Biome 2 escopa `plugins` por `includes`; se não, a checagem cai para `apps/app/test/estilo.test.ts`.

**Aceite:** `pnpm --filter @farol/tokens test`, `build` + `git diff --exit-code packages/tokens/dist`, `pnpm biome ci .` verdes; nenhuma tela alterada.

### P1 — primitivas

Em `apps/app/src/agenda/componentes.tsx`:

- `Texto({ papel, tom, children })` — os 7 papéis × tons (`padrao`, `tinta`, `acao`, `apoio`, `sobre`, `gratuito`, `erro`). Mata os 81 `fontSize` inline.
- `Botao({ variante: "primario" | "secundario" | "texto", tamanho: "md" | "lg" })` — absorve `BotaoPilula` e o CTA do splash (56). Mantém 52 como padrão.
- `Cartao` (superfície + raio 18 + padding 16), `Selo` (hoje local em `evento/[id].tsx`), `Texto` de sobrancelha.
- `Chip` e `CampoBusca` passam a usar `Texto` e `control`; `BotaoIcone` usa `radius.full`.
- `Acao` (`@expo/ui`) sobrevive, documentada como "controle de lista".

**Aceite:** `componentes.tsx` e `ui.tsx` sem literal de fonte/raio; telas intocadas; `pnpm --filter @farol/app test`.

### P2 — telas, uma por PR temático

Ordem por tráfego e por dívida:

1. **Início** — filtro passa a azul; 5 chips usam `apoio`; CTA "Ver agenda" em `Botao`.
2. **Agenda + barra + folha de filtros** — mesmo botão de filtro da Início e mesmo rótulo de acessibilidade (`agenda.filtros` nos dois, hoje divergem); ordem em `apoio`; folha com raio 22.
3. **Evento** — cabeçalhos 20/19/18 → `secao`/`bloco`; tiles de ação só com tokens; `CanalConvite` com `full`; remove `palette.*` direto.
4. **Mapa + Favoritos + Avisos + Sobre + Conta** — `Tela` como único título 28; `Sobre` usa `display`/`corpo` em vez de `texto` local; Conta intocada em estrutura.
5. **Splash + `+not-found` + `ui-demo`** — CTA em `Botao lg`; `ui-demo` vira a vitrine dos papéis (é a tela de conferência visual do time).

**Aceite por PR:** zero literal de fonte/raio/cor no arquivo tocado; captura de tela antes/depois em `docs/evidencias/` (claro e escuro, 375 px e 1440 px); `font_scale` 2× sem truncar título; TalkBack/VoiceOver não regridem (rótulos existentes preservados).

### P3 — trancar

1. `no-raw-text-size` e `no-raw-pressable` de `warn` para **error**.
2. Lista de exceções reduzida a `evento/[id].tsx` (tiles) e `barraFiltros.tsx` (ordem); cada uma com `// identidade: exceção` e motivo.
3. `pnpm turbo run typecheck test --force`, `pnpm biome ci .`, `npx expo install --check`, `npx expo-doctor`.
4. Fechar o checklist de a11y pendente (`docs/a11y/f0-ui-native.md`) ao menos no eixo `font_scale`, que este plano toca.

**Aceite:** contagens finais — tamanhos distintos 12 → **6**; pesos 4 → **3**; raios em uso 9 → **5 + full**; sistemas de botão 3 → **2**; botão de filtro 2 visuais → **1**; `cores.primary` 1 → **0**; `palette.*` direto 7 → **0**.

## 4. Mapa de migração

| Hoje              | Vira             | Regra                                    |
| ----------------- | ---------------- | ---------------------------------------- |
| 28 e 26           | `display` 28     | um título por tela                       |
| 22 (seção, folha) | `secao` 22       | cabeçalho de página                      |
| 20, 19, 18        | `bloco` 18       | dentro de cartão/bloco                   |
| 17 (cartão)       | `bloco` 18       | mesmo papel do anterior                  |
| 16                | `corpo` 16       | parágrafo e campo                        |
| 15, 14            | `apoio` 15       | metadado e rótulo                        |
| 13, 12            | `legenda` 13     | rodapé, "Publicado por", contagem        |
| 13 caixa alta     | `sobrancelha` 13 | categoria                                |
| pesos 500/700     | 400/600/800      | 700 em botão → 600; 500 em tagline → 400 |

## 5. O que este plano não faz

- Não troca logo, paleta, ilustrações nem o Figma; não cria tema escuro novo (só confere o existente).
- Não adiciona fonte licenciada. Se a marca quiser uma display própria depois, entra como papel `display` — a escala já está pronta para receber.
- Não mexe em `apps/painel`: público e tarefa são outros (curadoria em MUI). O `DESIGN.md` do painel já declara "sem novo tema" — está correto e fica.
- Não reescreve textos nem fluxo: padroniza a forma do que já existe. A única mudança de rótulo é o de acessibilidade do botão de filtro, para as telas usarem o mesmo nome.
- Não promete medir performance: ADR-0002/0003 seguem abertos.

## 6. Riscos

| Risco                                                                       | Mitigação                                                                          |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1–2 px de deslocamento mudam telas já aprovadas                             | captura antes/depois no mesmo PR; nenhuma mudança de layout, só de estilo          |
| `typography` em `tokens.json` quebra o `strictObject` e o `dist` versionado | P0 muda schema + renderer + regenera + testa no mesmo commit                       |
| Regra Biome escura demais vira ruído                                        | entra como `warn` em P0, vira `error` só em P3, com exceções nomeadas              |
| Modo escuro só conferido em código, não em tela                             | toda captura sai nos dois modos; `splash-*` continua creme por decisão documentada |
| `font_scale` 2× nunca foi testado (checklist F0 aberto)                     | vira critério de aceite de P2/P3                                                   |

## 7. Verificação

```sh
pnpm --filter @farol/tokens build && git diff --exit-code packages/tokens/dist
pnpm --filter @farol/tokens test
pnpm turbo run typecheck test --force
pnpm biome ci .
bash tooling/biome-plugins/test.sh
cd apps/app && APP_VARIANT=production npx expo export --platform android --platform ios --platform web
```

## 8. Execução (13/12/2026)

P0–P3 implementados no mesmo dia. Números medidos depois da migração:

| Dimensão                   | Antes                             | Depois                                                         |
| -------------------------- | --------------------------------- | -------------------------------------------------------------- |
| Tamanhos de fonte literais | 81 usos / 12 valores              | **0** fora de `componentes.tsx` (que lê `typography`)          |
| Pesos                      | 4                                 | **3** (`400`/`600`/`800`, validados no schema)                 |
| Entrelinha                 | 5 declarações                     | definida nos 7 papéis                                          |
| Raios                      | 9 + literais 28/11/22             | 5 semânticos + `full`                                          |
| Sistemas de botão          | 3                                 | 2 (`Botao` da marca + `Button` nativo de lista)                |
| Botão de filtro            | amarelo na Início, azul na Agenda | azul no fundo claro, branco sobre o hero; mesma forma e rótulo |
| `cores.primary` (teal)     | 1                                 | **0**                                                          |
| `palette.*` direto         | 7                                 | **0**                                                          |

O que entrou: `typography`, `control` e `radius.full` em `tokens.json` (schema, gerador e
`dist/`), pares de contraste novos, `apps/app/test/identidade.test.ts` (deriva de cor em
`public/index.html`, manifest e `app.config.ts`), plugin GritQL `no-raw-text-size` em
`tooling/biome-plugins/` (erro, com fixture própria) e as primitivas `Texto`, `Botao`,
`Cartao` e `Selo` — `BotaoPilula` foi renomeado para `Botao`.

Desvios do plano, com motivo:

- **`fontFamily` não virou token.** React Native e react-native-web já aplicam a mesma pilha
  de sistema nas três plataformas; um token só criaria um `Platform.OS` em cada texto sem
  mudar pixel. A decisão está no §2.2 e aqui.
- **`no-raw-pressable` não foi implementado.** Os `Pressable` que restam são controles com
  desenho próprio (tiles do evento, alternador de ordem, botões de localização e filtro);
  numa regra de lint eles viram exceção permanente, não guarda-corpo.
- **`ui-demo` não virou vitrine dos papéis.** É tela de desenvolvimento; rótulos fixos ali
  disparam o aviso de i18n sem ganho de conferência.
- **`+not-found` e `splash` migraram junto com P2** em vez de esperar o último PR: eram os
  últimos `Pressable` de CTA fora da primitiva.

**2º lote (mesmo dia): topo unificado.** `Topo` em `componentes.tsx` (barra + identidade +
ferramentas + faixa) passou a ser o começo de toda tela — `Início` com a logo, as demais abas
com o título, detalhes com a barra nativa azul (§2.6). A busca e os filtros da `Agenda` e do
`Mapa` subiram para o topo; o chip ativo virou branco sobre o azul; `Perfil` ganhou título.

## 9. Alternativa rejeitada

Criar um novo pacote `packages/ui-app` com todas as primitivas de tela. Rejeitado: `@farol/ui-native` já é a camada fina sobre `@expo/ui` e as primitivas visuais dependem de `useCores()` e das telas do app; um pacote a mais separa o desenho de quem o usa sem ganhar reuso fora do app. `componentes.tsx` continua sendo o lugar — o que muda é que ele passa a ser o **único** lugar.
