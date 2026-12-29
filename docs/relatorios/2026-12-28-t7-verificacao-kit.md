# T7: verificação independente do "Farol no kit soberano"

- **Data:** 28/12/2026
- **HEAD verificado:** `d1d07b2` (`feat/kit-soberano`, commits 21aeee9..d1d07b2); T3 em `c10a1c0` (`feat/agenda-farol`)
- **Quem verificou:** subagente que não fez o trabalho. Só leitura nos repositórios, ambiente local.
- **Resultado:** tudo o que foi executado passou. Uma cláusula do plano está REPROVADA pela letra (T2, hashes do export web) e outra foi descumprida só na forma (T1, teste 020 alterado). Lembretes com `org` ligado não têm teste.

## Resultado por item

| Item                                                 | Resultado                | Evidência                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. T1, pgTAP                                         | APROVADO, com ressalvas  | `supabase test db` em pilha isolada: `Files=23, Tests=592, Result: PASS`. (a) só o recorte: 021:326-342. (b) sem `p_org` = v1: 021:299-313. (c) organização inexistente dá erro 22023: 021:363-371. Conferi que a cópia do v1 dentro do 021 é idêntica à migração `20261215000100` nas três funções. Ressalvas em "Desvios" |
| 2a. T2, testes do app                                | APROVADO                 | `pnpm --filter @farol/app test`: 13 arquivos, 170 testes. `org.test.ts` 171 (recorte) e 187 (marca)                                                                                                                                                                                                                         |
| 2b. T2, `e2e:esqueleto` sem a variável               | APROVADO                 | saída 0, 7/7 passos, `"ok":true`                                                                                                                                                                                                                                                                                            |
| 2c. T2, export web com "os mesmos arquivos e hashes" | **REPROVADO pela letra** | `expo export` de 96188cf e de d1d07b2, sem `EXPO_PUBLIC_ORG`: 50 arquivos em cada; 15 bundles JS e o `index.html` mudam. Ver "Julgamento do export web"                                                                                                                                                                     |
| 3. T3, app do kit                                    | APROVADO, com lacunas    | `node --test app-agenda.spec.mjs`: 3/3. Rodou contra a pilha isolada (57321), por `FAROL_SUPABASE_URL` e `FAROL_DB_CONTAINER`; o stack compartilhado continuou parado. `teste_org.py`: TUDO OK                                                                                                                              |
| 4. T4a                                               | APROVADO                 | `reproduzir.ts`: saída 0, `SONDAGEM OK`. O relatório escolhe OIDC customizado (`custom:conta-rede`)                                                                                                                                                                                                                         |
| 5. T4                                                | APROVADO, com lacunas    | `painel-login-kit.ts`: saída 0, 12 `[ok]`, `E2E PAINEL-LOGIN-KIT OK`, com "Confirm email" ligado e desligado. pgTAP 022 passa                                                                                                                                                                                               |
| 6.1 Evento em dois recortes                          | APROVADO                 | 021:343-349; `org.test.ts`:388                                                                                                                                                                                                                                                                                              |
| 6.2 Recorte vazio                                    | APROVADO                 | 021:373-379; `org.test.ts`:360                                                                                                                                                                                                                                                                                              |
| 6.3 E-mail não verificado                            | APROVADO                 | 022:44-56; `painel-login-kit.ts`:419-433                                                                                                                                                                                                                                                                                    |
| 6.4 Favoritos com `org`                              | APROVADO na web          | `org.test.ts`:404-424, com `favoritos.web`. O arquivo nativo (`favoritos.ts`) não é testado com `org`                                                                                                                                                                                                                       |
| 6.4 Lembretes com `org`                              | NÃO OBSERVADO            | nenhum teste cobre, e não há "lembrete" em `apps/app/src` nem em `packages/i18n/src` neste HEAD                                                                                                                                                                                                                             |
| 6.5 Contrato v1 para binário antigo                  | APROVADO                 | 021:299-313 (saída) e 021:205 (sem sobrecarga ambígua). Sondagem HTTP minha, com corpos no formato v1 (`{}` e `{p_apos,p_limite}`): 200, `farol:contrato` = `v1`, sem `farol:org`. Nenhum teste do repositório faz isso por HTTP                                                                                            |
| 7. Mordida do 023                                    | APROVADO                 | sem `rede-das-artes` na linha `farol`, o 023 falha em 5 de 9 (2, 5, 6, 7, 8) e os outros 22 arquivos passam. Desfeito: 592 testes, PASS                                                                                                                                                                                     |
| 8. Suítes gerais                                     | APROVADO                 | `lint`: 348 arquivos, saída 0. `typecheck --force`: 8/8, sem cache. Painel 61, tokens 176, ui-native 7 testes. `check:tooling`: saída 0                                                                                                                                                                                     |

## Julgamento do export web (2c)

**Atualização de 28/12/2026:** o Lucas aceitou reescrever o critério para "os mesmos arquivos do build atual, e `index.html` igual salvo os nomes dos bundles JS". Pelo critério novo, o item 2c está **APROVADO** com a evidência abaixo.

O plano pedia "os mesmos arquivos e hashes do build atual". Isso não acontece e não pode acontecer, porque a T2 muda o código do app.

O que sustenta a intenção ("sem a variável, é o Farol de hoje"):

- os dois exports têm 50 arquivos; só os bundles JS e o `index.html` diferem;
- o `index.html` difere em uma linha, a dos nomes dos bundles;
- `org.test.ts` 265-336 confere consulta, cores, textos e configuração sem a variável.

Não comparei as duas versões renderizadas no navegador. Sugestão: trocar o critério por "mesma lista de arquivos, `index.html` igual fora os nomes dos bundles, testes sem `EXPO_PUBLIC_ORG` verdes". A decisão é do Lucas.

O bundle do Farol também passa a levar a marca da Rede (texto e cores), sem uso.

## Desvios do plano

- **T1, teste 020.** O plano diz que o teste v1 antigo "não muda". O commit 21aeee9 mudou nele as assinaturas das funções (`p_org`), sem tocar nas conferências de conteúdo.
- **T1, fixture.** O plano pede SHA-256 de um fixture v1; o 021 compara o md5 com uma cópia das funções v1. A prova é equivalente. O teste usa organizações `t21-*`, não `rede`.
- **T3, lugar.** O plano cita `website-t3b` e `e2e/agenda.spec.ts`; o que existe está no site Astro (`/app`) e em `planejamento/integracao/e2e`.
- **T4, Playwright.** Não existe `login-kit.spec.ts`. O e2e por HTTP cobre entrada, recusa e login por código usando o código do painel. Ficam sem cobertura em navegador real: o clique até o Dex, a leitura da URL de volta pelo supabase-js e a lista renderizada. `LoginPage.test.tsx` cobre botão e aviso de erro com cliente simulado. "Vê a curadoria" está provado nos dados, não na tela.
- **T4, cliente no Dex.** `painel-farol` só existe como proposta em `2026-12-24-dex-cliente-painel-farol.md`. O critério de teste usa um Dex local com esse cliente e está coberto. A entrega em `dex/values.yaml` não foi feita, e nada prova o login com o Dex de produção.

## Lacunas

- **T3, link.** O teste confere o `href` para `farol.app.br/evento/<id>`; não abre a página, como o plano pede.
- **T3, build.** Usei o `dist` já existente (24/12, 00:58). Nenhum fonte é mais novo que ele, mas não refiz o build.
- **Organização `rede`.** Nenhuma migração a cadastra; o T3 passa porque a fixture a cria. Sem essa linha no banco, o app do kit com `APP_FAROL_ORG=rede` mostra "Agenda indisponível", e o app do Farol com `EXPO_PUBLIC_ORG=rede` dá erro. A linha é necessária antes da T5.
- **Lembretes.** Se entrarem com o trabalho de notificações, precisam de teste com `org` ligado.

## Ambiente

- Um `supabase start` da pilha isolada falhou uma vez (`DbSetupError: error running container: exit 1`); a segunda tentativa, sem mudança, subiu. Causa não investigada.
- Containers e volumes da verificação removidos. `supabase_db_farol` segue parado, como antes.
- W e o worktree do T3: `git status --short` vazio. Em W só mudaram logs ignorados de `.turbo/`.
- Árvore principal: status, HEAD, diff e hashes dos arquivos não versionados iguais aos do início.
- Logs da execução ficaram só na máquina de quem verificou (scratch temporário).
