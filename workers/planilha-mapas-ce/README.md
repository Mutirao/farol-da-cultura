# @farol/planilha-mapas-ce

Este pacote liga a planilha de programação ao Mapa Cultural do Ceará. A cada 5 minutos, um fluxo
no `n8n.caicara.dev` lê a aba `Eventos`, escolhe as linhas com `Publicar = sim` que mudaram desde
o último envio e, se estão validadas (`Status` = `Ok`), grava evento e ocorrência no Mapa: cria se a linha não tem `ID no Mapa` e
atualiza se tem. Depois grava o ID e o retorno na própria linha e acrescenta um registro na aba
`Envios do Mapa`.

- Decisão: [ADR-0014](../../docs/adr/0014-escrita-no-mapa-ce-pela-planilha.md) (Proposto,
  aguarda o aceite do Lucas). Plano: [23/12/2026](../../docs/plans/2026-12-23-plano-planilha-n8n-mapa-ce.md).
- Contrato entre as partes: [`CONTRATO.md`](CONTRATO.md). Contrato de escrita medido no Ceará:
  [`SONDAGEM-CE.md`](SONDAGEM-CE.md).
- **Estado em 23/12/2026:** o código e os testes locais existem. **Nada deste pacote rodou ao
  vivo:** o fluxo não foi implantado, e `sondar-contrato.ts`, `implantar.ts --autorizado` e
  `e2e.ts` nunca foram executados. A única escrita no Mapa CE foi a sondagem manual autorizada
  pelo Lucas, com os rascunhos apagados no fim.

## Como funciona

1. **Leitura.** O gatilho dispara a cada 5 minutos e o fluxo lê `Eventos` e `Espaço` com os
   valores exibidos. A leitura que começa mais de 30 s depois do gatilho termina sem ler nada, e a
   execução é cortada em 200 s. As duas regras evitam que uma leitura alcance a seguinte.
2. **Escolha.** Entra a linha com `Publicar = sim` cuja impressão digital difere da guardada em
   `Controle do envio`. São no máximo 20 por leitura, e nenhuma linha começa depois de 120 s; o
   resto fica para as próximas. A cada leitura a fila começa em outra linha. Linha com retorno de
   estado desconhecido não entra. **Só linha validada vai ao Mapa:** com `Status` diferente de `Ok`,
   a linha é recusada, com o motivo no retorno, com ou sem ID e nos dois modos.
3. **Reserva.** Antes de chamar o Mapa, o fluxo grava `enviando …` em `Controle do envio`, relê
   e só segue se achar essa reserva em uma única linha, ainda com `sim` e com o mesmo conteúdo.
   Se a planilha não aceitar a gravação, nada vai ao Mapa e a linha volta na leitura seguinte.
4. **Mapa.** Sem ID, o fluxo procura evento igual do Farol (nome, data, hora e espaço) e adota o ID
   se achar um. Se esse ID já está em outra linha, recusa a linha como repetida. Se não achar, cria
   rascunho, cria a ocorrência e, no modo `publicar`, publica. Com ID, confere o dono 171686 e
   atualiza.
5. **Rota `completar`.** Se o ID é de um rascunho do Farol sem nenhuma ocorrência, o fluxo aplica a
   linha, cria a ocorrência que falta e, no modo `publicar`, publica.
6. **Gravação, em dois pedidos.** O fluxo relê a aba e acha a linha pela reserva, que a acompanha
   se alguém ordenar ou inserir linhas. O primeiro pedido grava `ID no Mapa`, `Retorno do envio` e
   `Controle do envio`. O segundo, só em `criado` e `atualizado` no modo `publicar`, marca só a
   coluna A. `Validação` é fórmula sobre `Status` e o fluxo nunca a escreve. Se um pedido falhar, o
   outro ainda vale. O modo `rascunho` nunca marca.
7. **Conferência.** O fluxo relê a aba. Se a gravação caiu em outra linha, porque alguém inseriu ou
   apagou uma naquele instante, ele devolve os valores que estavam lá, registra a `restauração` e
   grava mais uma vez na linha certa.
8. **Registro.** Todo envio com resultado ganha uma linha em `Envios do Mapa`, mesmo quando a linha
   da aba `Eventos` não foi achada. Sem essa aba, nada é enviado.

### O que faz uma linha ser enviada de novo

A **impressão digital** é calculada sobre **o que iria ao Mapa**, não sobre as células. Com
`Publicar = sim`:

| Mudança                                                             | A linha volta sozinha?              |
| ------------------------------------------------------------------- | ----------------------------------- |
| Nome, data, hora, espaço, descrição ou outra coluna que vai ao Mapa | sim                                 |
| Preencher ou corrigir `ID no Mapa`                                  | sim, como atualização desse evento  |
| Cadastrar ou corrigir o espaço na aba `Espaço`                      | sim                                 |
| `Status` passar a `Ok`                                              | sim                                 |
| `Status` deixar de ser `Ok`                                         | sim, uma vez, para ser recusada     |
| Trocar o modo do fluxo de `rascunho` para `publicar`                | sim, se a linha tem ID (ver abaixo) |
| Coluna nova, anotação ou outra coluna que não vai ao Mapa           | não                                 |
| Correção feita direto no Mapa                                       | não: apague `Controle do envio`     |

Linha editada durante o envio volta na leitura seguinte com a versão nova.

**Não edite `Controle do envio` enquanto ele disser `enviando …`.** A reserva vence em 15 minutos:
depois disso, a linha vira [estado desconhecido](#falha-estado-desconhecido) e não é reenviada.

## Arquivos

| Caminho                         | O que é                                                                                                                                  |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/escolher-linhas.js`        | escolha das linhas de cada leitura, impressão digital e reserva                                                                          |
| `src/mapear-linha.js`           | `mapearLinha(entrada, config)`: transforma uma linha em evento + ocorrência ou em lista de erros por campo                               |
| `src/planejar-gravacao.js`      | o que gravar na linha e no registro, os textos de `Retorno do envio` e a restauração                                                     |
| `src/jwt.js`                    | assina o token do Mapa (HS256/HS512) com `node:crypto`                                                                                   |
| `n8n/passos.js`                 | funções puras de cada passo do fluxo (rotas, mensagens, leitura das respostas)                                                           |
| `n8n/fluxo.modelo.json`         | o fluxo com os nós Code apontando para as fontes                                                                                         |
| `n8n/fluxo.json`                | **gerado** por `scripts/montar-fluxo.ts`; não edite à mão. Traz marcadores no lugar da planilha, do modo e da credencial do Google       |
| `scripts/montar-fluxo.ts`       | gera `n8n/fluxo.json`; `--check` falha se ele estiver defasado                                                                           |
| `scripts/verificar-segredos.ts` | procura token, chave privada e valores dos `.env` nos arquivos do pacote e nos alterados fora dele; imprime só nomes, linhas e contagens |
| `scripts/sondar-contrato.ts`    | sondagem do Mapa CE. Exige `--autorizado`                                                                                                |
| `scripts/implantar.ts`          | grava as credenciais e o fluxo no n8n pela API. Exige `--autorizado`                                                                     |
| `scripts/e2e.ts`                | teste ao vivo na planilha real: cria e atualiza um rascunho por uma linha de teste e limpa os dois. Exige `--autorizado`                 |
| `test/`                         | vitest; `test/fixtures/planilha` são amostras da planilha real e `test/fixtures/ce` são leituras públicas do Mapa CE                     |

## Comandos locais

Na raiz do monorepo, sem rede:

```bash
pnpm --filter @farol/planilha-mapas-ce test
pnpm --filter @farol/planilha-mapas-ce typecheck
pnpm exec biome ci workers/planilha-mapas-ce
node workers/planilha-mapas-ce/scripts/montar-fluxo.ts           # regenera n8n/fluxo.json
node workers/planilha-mapas-ce/scripts/montar-fluxo.ts --check   # sai 1 se estiver defasado
node workers/planilha-mapas-ce/scripts/verificar-segredos.ts
```

Depois de mudar `src/*.js` ou `n8n/passos.js`, regenere `n8n/fluxo.json`. O `implantar.ts` recusa
um fluxo defasado. O `verificar-segredos.ts` só vê os arquivos de fora do pacote enquanto não
foram commitados; depois disso, quem os cobre é o gitleaks do CI.

## Credenciais e segredos

| O quê                                        | Onde fica                                                                                                                           | Quem usa                                         |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `MAPAS_PUBLIC_KEY`, `MAPAS_PRIVATE_KEY`      | `~/.config/mapas-ce-gov-br/.env`, modo 600                                                                                          | os três scripts de rede, só em memória           |
| Chave da API do n8n                          | `N8N_API_KEY` em `~/.config/n8n-caicara/.env` ou `N8N_CAICARA_DEV_API_KEY` em `~/.config/mapas-ce-gov-br/.env`; os dois em modo 600 | `implantar.ts` e `e2e.ts`                        |
| Token do Mapa (JWT assinado)                 | credencial do n8n `Mapa CE — token do aplicativo` (header `Authorization`, sem `Bearer`)                                            | os nós do fluxo que falam com o Mapa             |
| Acesso à planilha                            | credencial OAuth do n8n `Google Drive account` (gmail do Lucas), que já existe                                                      | os nós do fluxo que falam com o Google e o `e2e` |
| JSON da conta de serviço (só na alternativa) | `~/.config/farol/google-conta-servico.json`, modo 600, ou o caminho em `GOOGLE_CONTA_SERVICO` no `.env` do n8n                      | `implantar.ts` sem `--credencial-google`         |

Nenhum valor de chave ou token vai para chat, issue, commit, log, célula da planilha ou este
repositório. O **id da planilha** não é segredo, mas também não entra nos documentos nem no
`fluxo.json`: ele é passado em `--planilha` e fica no nó `Configuração` do fluxo implantado. O
`implantar.ts` imprime esse id; não cole a saída dele em documento.

### Risco da credencial OAuth

A credencial `Google Drive account` serve ao teste e à produção, por decisão do Lucas. Ela tem três
limites:

- **Pode expirar em 7 dias.** Se o app OAuth do Google Cloud for do tipo externo e estiver com o
  status "Testing", o Google
  [expira o refresh token em 7 dias](https://developers.google.com/identity/protocols/oauth2#expiration).
  O status desse app não foi conferido. Veja em Google Cloud Console → Google Auth Platform →
  Audience.
- **Precisa poder escrever em planilhas.** O escopo `drive` basta; `drive.file` e
  `drive.readonly`, não. A gravação com esta credencial não foi testada.
- **É pessoal.** Trocar a senha, revogar o acesso ou perder a edição da planilha para o fluxo.

**Quando o token expira, o fluxo para em silêncio.** Sem acesso à planilha, ele não consegue
registrar a falha em `Envios do Mapa`. O sinal na planilha é indireto: linhas com `sim` continuam sem
retorno e nada novo aparece no registro. No n8n, as execuções do fluxo aparecem com erro. Veja
[Quando a linha não muda](#quando-a-linha-não-muda).

Para resolver, publique o app OAuth ("In production") e reconecte a credencial no n8n, ou passe
para a conta de serviço.

### Alternativa: conta de serviço

1. Crie a conta de serviço no Google Cloud, com a API do Google Sheets ativa, e salve o JSON no
   caminho da tabela, em modo 600.
2. Compartilhe a planilha com o e-mail da conta, como editora. Inclua a conta nas proteções de
   intervalo.
3. Rode o `implantar.ts` **sem** `--credencial-google`. Ele cria ou atualiza a credencial
   `Google — conta de serviço da planilha (Farol)` e a liga ao fluxo.

## Roteiro de ativação

Não há cópia de teste: por decisão do Lucas, o fluxo roda direto na planilha
`[Farol] Mapa de Eventos _ BKP 11/2026`, primeiro em modo `rascunho`. Cada passo só começa depois
do anterior e da autorização dele (ADR-0014, "Limites de autorização").

### 1. Preparar a planilha

- No fim da aba `Eventos`, crie as colunas `Publicar`, `ID no Mapa`, `Retorno do envio` e
  `Controle do envio`, com esses nomes exatos. Deixe `Publicar` vazia em todas as linhas.
- Confira que a coluna `Status` existe. **Só saem as linhas validadas, com `Status` = `Ok`** (decisão
  do Lucas, 23/12/2026): `sim` numa linha com `Status` vazio, `Cancelado` ou `Atualizado` é recusado.
- Crie a aba `Envios do Mapa` com este cabeçalho na linha 1, nesta ordem: `Data e hora`, `Linha`,
  `Nome (até 110 caracteres)`, `Data inicial`, `Hora inicial`, `Espaço`, `Ação`, `ID no Mapa`,
  `Retorno do envio`, `Observação`.
- Levante quem edita a planilha e proteja as quatro colunas novas para pessoas nomeadas. A conta
  da credencial do Google precisa estar entre elas: se não puder gravar, nada é enviado e o aviso
  só aparece em `Envios do Mapa`.

### 2. Conferir a credencial do Google

Leia a seção [Risco da credencial OAuth](#risco-da-credencial-oauth) e pegue o id da credencial na
URL dela, aberta no n8n.

### 3. Implantar em modo `rascunho`

```bash
node workers/planilha-mapas-ce/scripts/implantar.ts --autorizado \
  --planilha <id da planilha> --modo rascunho \
  --credencial-google <id da credencial> --ativar
```

- O id da planilha é o trecho entre `/d/` e `/edit` na URL.
- `--aba-eventos`, `--aba-espacos` e `--aba-registro` trocam os nomes padrão das abas.
- **Sem `--ativar`, o fluxo termina inativo.** Se ele estava ativo, o script o desativa antes de
  gravar credencial ou fluxo; se não conseguir desativar, não grava nada.
- Com `--ativar` num fluxo já ativo, a versão nova entra no ar assim que é gravada.
- A última linha da saída, `estado real: fluxo … ATIVO` ou `INATIVO`, é lida do n8n depois de tudo.
- Se já existe credencial do Mapa com o nome da tabela, ela é atualizada. Se a atualização falhar, o
  script para e não cria outra.

### 4. Testar ao vivo com a linha sintética

```bash
node workers/planilha-mapas-ce/scripts/e2e.ts --autorizado \
  --planilha <id da planilha> --espaco "<Nome na aba Espaço>"
```

Antes de rodar:

- Escolha um espaço com nome único e ID preenchido.
- O fluxo precisa estar ativo, em modo `rascunho` e lendo essa planilha. Senão, o script para antes
  de escrever. Ele também para se faltar coluna ou se o cabeçalho de `Envios do Mapa` for outro.
- **Peça que ninguém edite a aba `Eventos` durante o teste.** Se outra linha mudar no instante de uma
  escrita, o script para e mostra qual foi.
- Reserve uns 20 minutos: são até 6 de espera pela criação, até 6 pela atualização e 5 e meio na
  limpeza.

O que o script faz:

1. Imprime o nome da linha de teste, `TESTE FAROL — apagar <número>`. **Anote-o**: é com ele que se
   limpa um teste interrompido.
2. Salva `Eventos` e `Envios do Mapa` em `~/.local/state/farol/planilha-mapas-ce/eventos-<número>.json`,
   em modo 600.
3. Acrescenta a linha de teste com `Validação = TESTE` e `Status = Ok`, espera o `criado` e confere a linha, o
   registro e o rascunho no Mapa.
4. Muda hora e acesso, espera o `atualizado` e confere de novo.
5. Limpa, mesmo com falha ou `Ctrl+C`: tira o `sim`, espera 330 s para uma leitura em curso
   terminar, apaga a ocorrência e o evento no Mapa, **esvazia as células** da linha de teste e as do
   registro e apaga o fluxo auxiliar que criou no n8n. Não aperte `Ctrl+C` de novo esperando sair
   antes: a limpeza vai até o fim.

O script acha a linha de teste pelo nome, nunca por um número guardado, e não remove linha nenhuma.

| Código de saída | Significado                                                                             |
| --------------- | --------------------------------------------------------------------------------------- |
| `0`             | tudo conferiu e nada sobrou                                                             |
| `1`             | alguma conferência ou limpeza falhou; procure `FALHA` na saída                          |
| `2`             | faltou argumento, chave ou `--autorizado`, ou a implantação não serve; nada foi escrito |
| `130`           | interrompido por sinal, depois de tentar a limpeza                                      |

Depois do teste, à mão:

- Exclua a linha vazia que ficou em `Eventos`, no número que a saída mostra, e as linhas vazias em
  `Envios do Mapa`. Faça isso com o fluxo já desativado (passo 5).
- **Apague o arquivo salvo.** Ele tem o conteúdo da planilha e o script não o remove. Guarde-o só
  enquanto houver algo a conferir.

#### Limpar um teste interrompido

Se o processo foi morto, a rede caiu ou a saída tem `FALHA` na limpeza:

```bash
node workers/planilha-mapas-ce/scripts/e2e.ts --autorizado \
  --planilha <id da planilha> --limpar "TESTE FAROL — apagar <número>"
```

- O nome está no começo da saída do teste e na própria linha da aba `Eventos`.
- Faz só a limpeza do item 5 acima, com a mesma espera de 330 s. Não exige o fluxo ativo nem em modo
  `rascunho`, mas ele precisa existir no n8n e ler essa planilha.
- Só apaga no Mapa evento com exatamente esse nome e do dono 171686.
- Também salva as abas num arquivo novo, que precisa ser apagado à mão.
- Se a saída disser que a linha pode continuar com `Publicar = sim`, o Mapa não foi limpo. Ponha
  `não` à mão na linha e rode o comando de novo.
- Pode ser repetido. Se ainda sobrar algo, confira à mão a linha, o rascunho no Mapa e o fluxo
  `Farol e2e — auxiliar temporário (…)` no n8n.

### 5. Desativar até a decisão do passo 6

Desative o fluxo no n8n ou rode o comando do passo 3 sem `--ativar`.

### 6. Ativar em modo `publicar`

**É decisão do Lucas**, depois do gate T8 do plano. O comando é o do passo 3 com `--modo publicar`.

**A troca publica sozinha o que foi enviado em `rascunho`.** Nas leituras seguintes, até 20 linhas por
vez, toda linha com `Publicar = sim`, `Status` = `Ok` e `ID no Mapa` é reenviada como atualização: o evento vai ao ar e
a coluna A é marcada. `Validação` não muda: é fórmula sobre `Status`. Antes de trocar:

- filtre `Publicar = sim` e tire o `sim` do que não deve ser publicado;
- confira se não sobrou linha de teste;
- nas linhas que já estão no Mapa pelo importador, preencha `ID no Mapa` antes de pôr `sim`. Sem ID,
  a linha com a coluna A marcada **ou** com `Validação = PUBLICADO` é recusada. Nas linhas 2 a 1132,
  261 têm a coluna A desmarcada mas estão no Mapa: só `Validação` mostra isso.

Não são reenviadas só pela troca: as linhas em estado desconhecido, as `recusado` e as `erro` sem ID.
Voltar para `rascunho` também reenvia as linhas com ID, mas não despublica nada nem desmarca a
coluna A.

### Cuidado com linhas reais no modo `rascunho`

Enquanto o fluxo estiver ativo, qualquer linha real validada, com `Publicar = sim`, também é enviada. Sem ID,
vira rascunho. **Com o ID de um evento publicado, a alteração vai ao ar na hora**: esse modo não
despublica, mas também não segura a mudança.

### Repetir a sondagem do contrato

A sondagem já foi feita à mão. Para repeti-la com o script do pacote:
`sondar-contrato.ts --so-leitura --autorizado` e `sondar-contrato.ts --rascunho --autorizado`. O
que divergir de [`SONDAGEM-CE.md`](SONDAGEM-CE.md) atualiza esse arquivo.

## Onde ver o que aconteceu

- **Na linha:** `Retorno do envio`.
- **Na aba `Envios do Mapa`:** o histórico dos envios. `Observação` diz se a linha mudou de lugar, se
  não foi achada (o ID fica só aqui) ou se a planilha recusou alguma gravação. Também aparecem:
  - `falha da leitura: <motivo>`, quando a leitura inteira parou: coluna ausente, modo inválido;
  - `falha`, em `Ação`, com `N problema(s) em M linha(s) lida(s)`: a `Observação` diz a linha e o
    motivo, por exemplo uma célula protegida. Repete a cada leitura enquanto o problema durar;
  - `restauração`, em `Ação`, quando a gravação caiu em outra linha e foi desfeita. Se a
    `Observação` disser que as células foram esvaziadas, recupere os valores no histórico de versões
    da planilha.
- **Nas execuções do n8n: quase nada.** O n8n apaga a execução que termina em sucesso, e o fluxo
  termina em sucesso mesmo com linha recusada ou com problema. Em modo fila, a execução com erro ou
  cortada pelos 200 s **fica no banco do n8n com os dados lidos da planilha**, apesar de
  `saveDataErrorExecution: none`, até a limpeza periódica dele. O fluxo só termina com erro quando não
  consegue gravar o problema em `Envios do Mapa` ou não foi implantado direito.

Três casos **não** vão para o registro: falha ao ler o Mapa antes de escrever (o retorno na linha diz
`nova tentativa na próxima leitura`), linha que mudou ou ficou sem tempo antes de ser enviada e falha em
que a planilha ou a própria aba de registro está inacessível.

## O que significa cada `Retorno do envio`

O formato é `<situação> em <data e hora>`, seguido de `; id N`, `; <campo>: <mensagem>` e
`; aviso: <texto>` quando existem. A hora é de `America/Fortaleza`.

A primeira palavra diz o que fazer:

| Começa com                                   | O que aconteceu                                      | Como a linha volta                                                                 |
| -------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `criado`, `atualizado`                       | deu certo                                            | quando o conteúdo mudar                                                            |
| `recusado`                                   | a linha tem erro; nada foi ao Mapa                   | ao corrigir a linha, o ID ou a aba `Espaço`                                        |
| `erro`                                       | o Mapa recusou, ou uma conferência barrou o envio    | ao corrigir a linha ou o ID; se a correção foi no Mapa, apague `Controle do envio` |
| `erro` … `nova tentativa na próxima leitura` | o Mapa não respondeu a uma leitura; nada foi escrito | sozinha, a cada leitura                                                            |
| `falha`                                      | **não se sabe** o que ficou no Mapa                  | só depois de conferir o Mapa e apagar `Retorno do envio`                           |

### `criado` e `atualizado`

| Aviso no texto                                                     | Significado                                                                                       | O que fazer                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | --------------------------------- |
| nenhum                                                             | só ocorre em `atualizado` no modo `publicar`: evento e ocorrência atualizados e publicados        | nada                              |
| `Selo 34 não aplicado`                                             | sai em todo `criado` e na rota `completar`: o Mapa CE não tem rota de selo                        | aplicar o selo à mão, se precisar |
| `Modo rascunho: o evento ficou em rascunho`                        | gravado, mas não publicado; a coluna A não foi marcada                                            | nada, durante o teste             |
| `Modo rascunho: o evento já estava publicado e continua publicado` | o evento já era público e a situação dele não mudou                                               | conferir o evento, que está no ar |
| `Já existia evento igual no Mapa`                                  | o fluxo adotou o ID de um evento do Farol com mesmo nome, data, hora e espaço; nada foi duplicado | nada                              |
| `estava em rascunho sem ocorrência`                                | rota `completar`: a linha foi aplicada ao rascunho e a ocorrência que faltava foi criada          | nada                              |
| `a releitura confirmou a ocorrência`                               | a resposta do Mapa foi inconclusiva, mas a ocorrência está lá                                     | nada                              |

### `recusado`

| Texto                                                        | Significado                                                                                                            | O que fazer                                                                                                                                                                                                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<campo>: <mensagem>`                                        | valor inválido ou ambíguo naquele campo                                                                                | corrigir a célula ou a aba `Espaço`                                                                                                                                                                                                                      |
| `coluna ausente na planilha`                                 | o cabeçalho citado foi renomeado ou apagado                                                                            | restaurar o cabeçalho                                                                                                                                                                                                                                    |
| `Linha ainda não validada (Status vazio)`                    | a linha não foi validada; nada foi enviado, mesmo que ela tenha `ID no Mapa`                                           | validar a linha: `Status` = `Ok`. Ela volta sozinha na leitura seguinte                                                                                                                                                                                  |
| `Linha com Status "<valor>"`                                 | `Status` é `Cancelado`, `Atualizado` ou outro valor diferente de `Ok`; nada foi enviado, e o evento no Mapa não muda   | se a linha deve ir ao Mapa, validá-la de novo (`Status` = `Ok`); senão, deixar `Publicar = não`. Para tirar do Mapa um evento cancelado, faça à mão lá                                                                                                   |
| `Linha já publicada pelo importador (coluna A marcada)`      | a coluna A está marcada e não há ID; nada foi enviado, para não duplicar o evento                                      | preencher `ID no Mapa` com o ID do evento                                                                                                                                                                                                                |
| `Linha já publicada pelo importador (Validação = PUBLICADO)` | `Validação` diz `PUBLICADO` (1º lote do importador) e não há ID, mesmo com a coluna A desmarcada; nada foi enviado     | preencher `ID no Mapa` com o ID do evento. Se a linha é cópia de uma antiga para um evento novo, trocar nela a fórmula de `Validação` pela padrão, a que mostra `Validado` (a mensagem diz isso)                                                         |
| `o ID N está nas linhas X e Y`                               | a linha foi copiada com o ID. A original que não mudou continua como estava; se as duas mudaram, as duas são recusadas | na cópia, apagar `ID no Mapa`, `Retorno do envio` e `Controle do envio`, desmarcar a coluna A (e trocar a fórmula de `Validação` pela padrão, se ela mostrar `PUBLICADO`) e corrigir os dados, ou deixar `Publicar = não` nela. A original volta sozinha |
| `repetida da linha X`                                        | a linha descreve a mesma sessão (nome, data, hora e espaço) da linha X, que já tem o evento; nada foi duplicado        | corrigir os dados, se for outra sessão, ou deixar `Publicar = não`. Se a linha X foi apagada, apagar `Controle do envio`                                                                                                                                 |
| `Versão da entrada`                                          | o fluxo implantado mistura versões do código                                                                           | regenerar, implantar de novo e apagar `Controle do envio`                                                                                                                                                                                                |

### `erro`

| Texto                                                          | Significado                                                                        | O que fazer                                                                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `com este nome e sem ocorrência no Mapa`                       | há rascunho do Farol com este nome, de um envio que parou no meio; nada foi criado | pôr o ID indicado em `ID no Mapa`                                                |
| `eventos iguais no Mapa`                                       | há 2 ou mais eventos iguais; nada foi criado                                       | escolher o ID certo e preenchê-lo                                                |
| `O Mapa não confirmou a criação do evento` … `Nada foi criado` | o Mapa recusou o evento                                                            | ler o motivo e corrigir a linha                                                  |
| `O Mapa recusou a ocorrência`                                  | o evento ficou em rascunho, com o ID na linha                                      | corrigir a linha ou a aba `Espaço`: o envio com o ID cria a ocorrência que falta |
| `o Mapa recusou a publicação`                                  | evento e ocorrência gravados, mas em rascunho                                      | apagar `Controle do envio`                                                       |
| `Para publicar, apague o Controle do envio`                    | o evento ficou em rascunho porque o dono não pôde ser conferido antes de publicar  | apagar `Controle do envio`                                                       |
| `não foi encontrado no Mapa (ou está na lixeira)`              | o ID não existe ou foi apagado                                                     | corrigir o ID; se o evento foi restaurado, apagar `Controle do envio`            |
| `pertence a outro agente`                                      | o evento não é do Farol; nada foi alterado                                         | corrigir o ID                                                                    |
| `Ajuste à mão no Mapa`                                         | o evento tem 2 ou mais ocorrências, ou não está em rascunho e não tem nenhuma      | ajustar no Mapa e apagar `Controle do envio`                                     |
| `O Mapa não confirmou a linha no rascunho`                     | a rota `completar` parou antes de criar a ocorrência                               | ler o motivo e corrigir a linha, ou apagar `Controle do envio`                   |
| `O Mapa não confirmou a atualização do evento`                 | a alteração foi recusada; a ocorrência não foi tocada                              | idem                                                                             |
| `Evento atualizado, mas o Mapa não confirmou a ocorrência`     | nome e descrição mudaram; data, hora, espaço e preço, não                          | idem                                                                             |

Os três últimos também podem vir dentro de uma `falha`. A primeira palavra decide: com `erro`, o Mapa
recusou; com `falha`, não se sabe.

### `erro` com `nova tentativa na próxima leitura`

Não é preciso fazer nada: a linha tenta de novo a cada 5 minutos, sem limite de tentativas. Se durar,
confira se o Mapa está no ar.

| Texto                                                   | Significado                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------ |
| `Não foi possível procurar evento igual antes de criar` | a busca falhou; nada foi criado                                          |
| `Não foi possível conferir as ocorrências do evento`    | idem, ao conferir um evento de mesmo nome                                |
| `Leitura incompleta das ocorrências`                    | idem                                                                     |
| `O Mapa negou acesso ao evento`                         | a chave não alcança o evento ou deixou de valer: conferir o ID e a chave |
| `Não foi possível ler o evento`                         | a leitura falhou; nada foi alterado                                      |
| `Não foi possível ler as ocorrências do evento`         | idem                                                                     |

### `falha`: estado desconhecido

O texto termina com `estado desconhecido: confira no Mapa antes de reenviar; a linha só volta a ser
enviada depois que alguém apagar este retorno`. Editar a linha não adianta. Faça nesta ordem:

1. Procure o evento no Mapa pelo nome, inclusive entre os rascunhos, e o ID em `Envios do Mapa`.
2. Se o evento existe e a linha está sem ID, preencha `ID no Mapa`.
3. Se as ocorrências não conferem com a linha, ajuste-as no Mapa.
4. Apague o `Retorno do envio`. A linha volta na leitura seguinte.

| Texto                                                           | Significado                                                                                                                                                     |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `o Mapa não confirmou o envio`                                  | uma escrita ficou sem resposta clara; a mensagem seguinte diz qual                                                                                              |
| … `pode ter sido criado mesmo assim`                            | não se sabe se o rascunho foi criado                                                                                                                            |
| … `foi inconclusiva e a releitura`                              | não se sabe se a ocorrência foi criada, ou as que existem não conferem; o evento está em rascunho                                                               |
| … `a publicação não foi confirmada`                             | evento e ocorrência gravados; não se sabe se foi ao ar                                                                                                          |
| `sem resultado do fluxo` … `passou de 15 minutos sem resultado` | o envio foi cortado no meio, ou a linha foi copiada durante ele, e a reserva venceu; pode ou não ter chegado ao Mapa. O ID, se houver, está em `Envios do Mapa` |
| `sem resultado do fluxo`, com outro motivo                      | um passo do fluxo quebrou nessa linha                                                                                                                           |
| `resultado do fluxo não é o JSON do contrato`                   | o fluxo terminou sem um resultado reconhecível                                                                                                                  |

### Quando a linha não muda

- **`Publicar` diferente de `sim`**, ou nada mudou no que iria ao Mapa: não há o que enviar.
- **Fila:** com mais de 20 linhas, ou sem tempo na execução, ela entra numa das leituras seguintes. A
  ordem roda, para que linhas que falham sempre não prendam as outras.
- **`Controle do envio` com `enviando …`:** há um envio em curso, ou ele foi cortado e vence em 15
  minutos.
- **Linha não achada depois do envio:** o resultado está em `Envios do Mapa`.
- **A leitura inteira falhou:** procure `falha da leitura` em `Envios do Mapa`. Falta de coluna
  aparece como `colunas ausentes na aba Eventos: …; nada foi enviado`.
- **Nada aparece em lugar nenhum:** confira, nesta ordem, se o fluxo está ativo, se a aba
  `Envios do Mapa` existe e se a credencial do Google vale. O erro aparece na lista de execuções do
  n8n. Se precisar executar à mão no editor, **desative o fluxo antes e espere 5 minutos**, e reative
  depois. **Isso é uma leitura de verdade**: se funcionar, as linhas pendentes são enviadas.

**Nunca use "Execute workflow" com o fluxo ativo.** As duas execuções podem pegar a mesma linha e criar
dois eventos públicos.

## Trocar a chave do Mapa

1. No Mapa CE, gere uma chave de aplicativo nova, de preferência do usuário do agente "Farol da
   Cultura" (ADR-0014, pendência 2). O caminho na interface do Mapa não foi conferido.
2. Grave `MAPAS_PUBLIC_KEY` e `MAPAS_PRIVATE_KEY` em `~/.config/mapas-ce-gov-br/.env` com um editor
   local e mantenha o modo 600.
3. Rode o `implantar.ts` com os mesmos argumentos da implantação em vigor, inclusive o `--modo`. Ele
   assina o token novo e atualiza a credencial. Se o fluxo deve continuar ativo, inclua `--ativar`:
   sem ele, o script o desativa.
4. Confira no próximo envio que o Mapa aceitou o token.
5. Revogue a chave antiga no Mapa. O Ceará não confere a idade do token, então o antigo vale até
   essa revogação.

## Como desligar

- **Parar tudo:** desative o fluxo no n8n. A planilha deixa de ser lida e nada muda nela.
- **Parar uma linha:** tire o `sim` de `Publicar`. O evento continua como está no Mapa; o fluxo
  nunca apaga nem despublica.
- **Cortar o acesso ao Mapa:** revogue a chave no Mapa CE.
- **Cortar o acesso à planilha:** remova a credencial do Google do n8n ou o acesso da conta.

## O que já rodou ao vivo e o que falta

Em 23/12/2026, na planilha real, em modo `rascunho`, ficou confirmado:

- **n8n:** a API do n8n 2.11 aceitou o `implantar.ts` (credencial criada e depois atualizada,
  fluxo criado e depois regravado, ativar e desativar) e o fluxo auxiliar do `e2e.ts`.
- **Credencial do Google:** a credencial OAuth `Google Drive account` lê, grava, acrescenta e limpa
  células na planilha.
- **Releituras:** o Google devolveu as releituras parciais numa forma que o fluxo entende.
- **Mapa:** o Mapa CE aceitou o rascunho criado, com uma ocorrência e data e hora certas. Também
  aceitou a atualização, inclusive a edição da ocorrência com hora, preço e descrição novos.
- **Execuções:** nenhuma execução ficou guardada no n8n, nem a das 22:00, que terminou com
  "colunas ausentes… nada foi enviado".
- **Correções que só o teste ao vivo revelou:**
  - com resposta em texto, o nó HTTP do n8n põe o corpo em `data`, não em `body`;
  - `values:append` em `Aba!A1`, só uma célula e vazia, insere a linha no **topo** da aba. O
    intervalo agora cobre a largura do cabeçalho, no e2e e no registro do fluxo.

Ainda falta confirmar ao vivo:

- o corte de 200 s, o atraso do gatilho e o laço com várias linhas no modo fila;
- o tempo e a cota do Google com 20 linhas: são 4 releituras parciais por linha enviada;
- a memória dos workers durante uma leitura grande;
- a rota `completar`, que o `e2e.ts` não cobre;
- a troca de `rascunho` para `publicar`, com a marcação da coluna A, que o `e2e.ts` também não
  cobre;
- a busca por evento igual trazer rascunhos e publicados juntos;
- ocorrência semanal e virada da meia-noite.

**Limites conhecidos:** estão na [seção 7 do `CONTRATO.md`](CONTRATO.md#7-limites-conhecidos). O principal:
o Google Sheets não tem gravação condicional, então duas execuções no mesmo instante, como uma à mão
junto com a do gatilho, ainda podem enviar a mesma linha.

## Histórico: a troca do gatilho

Até 23/12/2026, o desenho era um Apps Script na planilha que chamava um webhook no n8n a cada edição.
Ele foi trocado antes de rodar ao vivo, porque o segredo do webhook ficava legível para qualquer
editor da planilha. Detalhes no [ADR-0014](../../docs/adr/0014-escrita-no-mapa-ce-pela-planilha.md).

## Pendências (decisões do Lucas)

- Aceite do [ADR-0014](../../docs/adr/0014-escrita-no-mapa-ce-pela-planilha.md).
- Ativação em modo `publicar`.
- Chave de administrador da instância × chave do usuário do agente "Farol da Cultura".
- Publicar o app OAuth ou passar para a conta de serviço, se o app estiver em "Testing".
- Imagem de divulgação (fatia T5 do plano): não implementada.
