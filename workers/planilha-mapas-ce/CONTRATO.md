# CONTRATO — planilha → n8n → Mapa Cultural do Ceará

- Vigência: este arquivo é a fonte única do contrato entre as partes (fluxo n8n,
  `src/escolher-linhas.js`, `src/mapear-linha.js`, `src/planejar-gravacao.js` e scripts).
  Mudança aqui muda todas as partes juntas, com teste: não altere um lado sem o outro.
- Pacote: `@farol/planilha-mapas-ce`. Fluxo: o n8n (`n8n.caicara.dev`) lê a planilha a cada 5
  minutos pela API do Google Sheets, manda as linhas escolhidas ao Mapa Cultural do Ceará
  (`https://mapacultural.secult.ce.gov.br`) e grava o retorno na própria planilha. Não há script
  na planilha nem endereço público de entrada no n8n.

## 1. Leitura da planilha e escolha das linhas

### Gatilho e configuração

- Schedule Trigger a cada 5 minutos. Três limites, juntos, evitam leituras sobrepostas:
  - a leitura que começa **mais de 30 s depois do disparo** (fila do n8n atrasada) termina sem ler
    nada (`conferirAtrasoDoGatilho`, no nó `Preparar leitura`);
  - `executionTimeout` do fluxo = **200 s**. O n8n só confere o corte entre um nó e outro, então o
    último nó HTTP ainda pode gastar as tentativas dele: até 30 s no Mapa e até 55 s no Sheets
    (3 × 15 s + 2 esperas de 5 s). No pior caso, 30 + 200 + 55 = 285 s, menos que os 5 minutos;
  - a reserva da linha (abaixo) cobre o que sobra. A execução manual no editor não passa por esses
    limites: não use "Execute workflow" com o fluxo ativo (seção 7).
- No máximo 20 linhas por leitura, em série (laço de uma em uma). Nenhuma linha **começa** depois de
  **120 s** de execução (`podeComecarLinha`): as que faltam não são reservadas nem tocadas e ficam
  para a leitura seguinte.
- Configuração não secreta no nó `Configuração`, preenchida pelo `scripts/implantar.ts`:
  `planilhaId`, `abaEventos` (padrão `Eventos`), `abaEspacos` (padrão `Espaço`), `abaRegistro`
  (padrão `Envios do Mapa`) e `modo` (`rascunho` | `publicar`). No repositório, `planilhaId` e
  `modo` são marcadores (`__PLANILHA_ID__`, `__MODO__`): o fluxo sem implantar para antes de ler;
  `modo` com outro valor para sem enviar nada.
- Credencial do Google: os nós HTTP do Sheets usam `predefinedCredentialType`; tipo e nome são
  marcadores no repositório (`__CREDENCIAL_GOOGLE_TIPO__`, `__CREDENCIAL_GOOGLE_NOME__`),
  preenchidos pelo `implantar.ts` em memória. Tipos aceitos: `googleApi` (conta de serviço, em modo
  HTTP com o escopo `https://www.googleapis.com/auth/spreadsheets`), `googleSheetsOAuth2Api` e
  `googleDriveOAuth2Api` (OAuth já existente no n8n). A conta ou o usuário precisam ter acesso de
  edição à planilha.

### Leitura

`GET https://sheets.googleapis.com/v4/spreadsheets/{planilhaId}/values:batchGet` com as abas
`Eventos` e `Espaço`, a linha 1 da aba de registro e `valueRenderOption=FORMATTED_VALUE` (valores
exibidos, como a pessoa vê; o mapeamento foi testado com eles).

A aba `Eventos` inteira só é lida essa vez. As releituras, quatro por linha enviada, usam o mesmo
endereço com `majorDimension=COLUMNS` e pedem só o necessário (`colunasDaPlanilha`, `lerReleitura`):

- para reservar e confirmar: o cabeçalho, a linha inteira e as colunas `ID no Mapa` e `Controle do
  envio` de `Eventos`; `Nome` e `ID no Mapa Cultural` de `Espaço`;
- para gravar e conferir: a coluna A, `Validação`, `Nome (até 110 caracteres)`, `Data inicial`, `Hora
  inicial`, `Espaço`, `Publicar`, `ID no Mapa`, `Retorno do envio` e `Controle do envio`.

Se uma dessas colunas sai do lugar durante a leitura, a releitura conta como falha: antes do Mapa, a
linha não é enviada; depois dele, nada é gravado na linha e o ID fica no registro.

Todo nó HTTP do Sheets tenta até 3 vezes (`retryOnFail`, 5 s entre elas, 15 s por tentativa), sem
`neverError`, porque com ele o n8n não tenta de novo. A exceção é `Gravar reserva`, com uma tentativa
só: repetir sem reler gravaria por cima da reserva de outra execução. Se ela falha, a linha volta na
leitura seguinte. Nenhum nó do Mapa tem nova tentativa
automática: escrita sem resposta é estado desconhecido.

**Falha da leitura inteira** (credencial, planilha inacessível, aba ausente, coluna exigida ausente,
`modo` inválido): nada é enviado, uma linha `falha da leitura: <motivo>` vai para a aba de registro
(coluna `Retorno do envio`, `Ação` = `falha`) e a execução termina em sucesso. Sem a aba de registro
também nada é enviado, porque o envio ficaria sem registro. Só quando nem a linha de falha pode ser
gravada a execução termina com erro.

**Dados de execução no n8n.** `saveDataSuccessExecution` e `saveDataErrorExecution` são `none`, mas em
modo fila o n8n 2.11.4 só apaga a execução que termina em **sucesso**. A que termina com erro, ou
cortada pelos 200 s, fica no banco com os dados de todos os nós até a limpeza periódica do n8n. Por
isso:

- problema numa linha ou na leitura vai para a aba de registro, e a execução termina em sucesso;
- as releituras trazem só as colunas usadas. Medido com o motor do n8n e uma aba de 3.517 linhas, 20
  linhas criadas somam 15 MB (eram 128 MB); com `Retorno do envio` preenchido em todas as linhas da
  aba, 45 MB (eram 181 MB).

**O que precisa ser visto tem de estar na planilha.**

### Escolha (`src/escolher-linhas.js`)

- Cabeçalhos aparados. Colunas exigidas na aba `Eventos`: `Validação`, `Nome (até 110
  caracteres)`, `Data inicial`, `Hora inicial`, `Espaço`, `Publicar`, `ID no Mapa`, `Retorno do
  envio` e `Controle do envio`.
- Impressão digital da linha: `v2:<hash>` (cyrb53, 14 dígitos hexadecimais) do JSON canônico da
  **saída de `mapearLinha`**, isto é, do que iria ao Mapa: ação, ID do evento, ID do espaço, situação
  pedida pelo modo e, na recusa, os erros. Consequências:
  - coluna nova ou anotação que o mapeamento não lê não reenvia;
  - reenviam: cadastrar o espaço que faltava, trocar `rascunho` por `publicar` e preencher
    `ID no Mapa` à mão;
  - controle antigo (`v1:`) conta como diferente e reenvia uma vez.
- Uma linha é candidata quando `Publicar` = `sim` (sem diferenciar maiúsculas, pontas aparadas), a
  impressão atual difere da guardada em `Controle do envio`, e `Retorno do envio` não indica estado
  desconhecido (`falha … estado desconhecido`): essa linha só volta a ser enviada depois que alguém
  apagar o retorno.
- `ID no Mapa` em mais de uma linha da aba (em geral, linha copiada): a linha é recusada, com erro no
  campo `ID no Mapa` dizendo em que linhas ele está. Duas exceções protegem a linha já publicada:
  - a que não mudou desde o último envio fica como está;
  - a única que ainda não foi recusada por esse motivo é a dona do ID, e as correções dela passam.
    Quem decide é o `Controle do envio`, não a ordem das linhas. Se a original e a cópia mudam entre
    duas leituras, não dá para saber qual é a dona e as duas são recusadas.

  Essa recusa só existe no `mapa` do item escolhido; por isso o ramo do Mapa usa esse `mapa` e não
  mapeia de novo.
- `Controle do envio` começando por `enviando` é reserva de um envio em curso: a linha é pulada. Com
  mais de **15 minutos**, a reserva venceu: a linha não passa pelo Mapa e vira estado desconhecido
  (seção 5). As vencidas vêm depois das linhas a enviar, no máximo 5 por leitura.
- Rodízio: o começo da fila avança a cada 5 minutos, para que linhas que falham sempre não prendam as
  outras. Avança uma linha; com mais de 20 candidatas, avança 20. As vencidas seguem a mesma regra.

### Reserva da linha (antes de qualquer chamada ao Mapa)

Para cada linha escolhida, nesta ordem:

1. Relê a linha, os IDs, os controles e `Espaço` (nó `Ler antes de reservar`). Se a linha, na mesma
   posição, já não pede envio, mudou, ou tem outra reserva, não é enviada nesta leitura.
2. Grava em `Controle do envio`, só nessa célula (nó `Gravar reserva`):
   `enviando <impressão> <id da execução>-<n> <hora UTC ISO 8601>`.
3. Relê (nó `Reler reserva`) e confirma: o valor está em **exatamente uma** linha, na mesma posição,
   que ainda tem `Publicar` = `sim` e a mesma impressão. Só então a linha segue para o Mapa (`Rota da
   confirmação` → `enviar`).
4. Sem confirmação, nada é enviado. Se a reserva ficou na aba, o controle é esvaziado e a linha volta
   na leitura seguinte.

Planilha que não aceita gravação (célula protegida) nunca chega ao Mapa. O Sheets não tem gravação
condicional: duas execuções no mesmo instante ainda podem se cruzar, entre a leitura do passo 1 e a
gravação do passo 2 (até 15 s, o tempo limite da chamada). Só acontece com execução manual durante uma
leitura.

### Entrada de `mapearLinha` (montada por `escolherLinhas`)

```json
{
  "versao": 1,
  "modo": "publicar" | "rascunho",
  "numeroLinha": 123,
  "linha": { "<cabeçalho da aba Eventos>": "<valor exibido como texto>" },
  "espacos": [ { "nome": "…", "idMapa": "8151" } ]
}
```

- As chaves de `linha` são os cabeçalhos da aba `Eventos` aparados (ex.:
  `Nome (até 110 caracteres)`). A coluna A, sem cabeçalho, é o checkbox de publicado e vai na
  chave `publicado` com `"TRUE"` ou `"FALSE"` (vazio vira `"FALSE"`; outro valor vai cru e o
  mapeamento recusa).
- `espacos` traz todas as linhas da aba `Espaço` cujo `Nome` é igual ao da célula `Espaço` da
  linha (sem diferenciar maiúsculas e espaços nas pontas), com `ID no Mapa Cultural` em
  `idMapa` (string vazia se não tem).

Exemplo mínimo (valores fictícios):

```json
{
  "versao": 1,
  "modo": "publicar",
  "numeroLinha": 123,
  "linha": {
    "publicado": "FALSE",
    "Validação": "Validado",
    "Status": "Ok",
    "Nome (até 110 caracteres)": "Pré-carnaval das luzes",
    "Data inicial": "30/01/26",
    "Hora inicial": "19:00",
    "Espaço": "The Lights",
    "Publicar": "sim",
    "ID no Mapa": "",
    "Retorno do envio": "",
    "Controle do envio": ""
  },
  "espacos": [{ "nome": "The Lights", "idMapa": "8220" }]
}
```

## 2. Resultado do ramo do Mapa

Cada linha com a reserva confirmada passa pelos nós do Mapa e termina no nó `Resultado do envio` com:

```json
{
  "situacao": "criado" | "atualizado" | "recusado" | "erro",
  "desfecho": "certo" | "desconhecido" | "tentar",
  "id": 12345,
  "erros": [{ "campo": "Hora inicial", "mensagem": "…" }],
  "avisos": ["…"]
}
```

- `desfecho` é definido em cada passo do ramo, e é ele que decide a gravação (seção 5), **nunca o
  texto** da mensagem. Resposta sem `desfecho` conta como `desconhecido`.

  | `desfecho`     | Quando                                                                                                                                                                                                                                                                                      |
  | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `certo`        | sabe-se o que ficou no Mapa: `criado`, `atualizado`, `recusado`; recusa explícita do Mapa (4xx com JSON, ou 2xx com `{ "error": true }`); conferência que barrou o envio (dono, ocorrências, evento igual); leitura do dono que falhou depois de o rascunho já ter sido criado e confirmado |
  | `desconhecido` | escrita (POST ou PATCH) sem confirmação: sem resposta, tempo esgotado, 5xx, resposta sem JSON, 2xx sem `id`                                                                                                                                                                                 |
  | `tentar`       | uma **leitura** do Mapa falhou (sem resposta, 401, 403, 5xx, sem JSON) **antes de qualquer escrita**; só com `situacao: "erro"`                                                                                                                                                             |

- `id` é `null` quando não existe evento (int caso contrário).
- `recusado` = validação falhou e nada foi enviado ao Mapa. `recusado` nunca grava `id` na
  planilha, mesmo que venha preenchido.
- `erro` = o Mapa respondeu com falha (`id` preenchido se o evento chegou a existir).
- `Publicar` diferente de `sim` volta como `recusado`, com erro no campo `Publicar` (a escolha nem
  envia essas linhas).
- Coluna que o mapeamento lê e que não veio em `linha` (cabeçalho renomeado ou apagado) volta
  como `recusado`, com `campo` = o cabeçalho esperado e mensagem começando por
  `coluna ausente na planilha` (ver seção 3).
- Ocorrência sem confirmação: antes de concluir, o fluxo relê as ocorrências do evento. Se a releitura
  mostra a sessão da linha, o envio segue; se falha ou não confere, `desconhecido`, com o `id`. No
  rascunho sem confirmação, a resposta é `erro` / `desconhecido` dizendo que o evento "pode ter sido
  criado mesmo assim".
- Rascunho órfão na criação: sem evento igual (mesmo nome, data, hora e espaço), mas com
  rascunho(s) do dono com este nome e **nenhuma** ocorrência, a resposta é `erro`, `id: null`,
  campo `ID no Mapa`, com os IDs: "Há rascunho N (ou rascunhos N, M) com este nome e sem ocorrência
  no Mapa; informe o ID na coluna ID no Mapa para completá-lo. Nada foi criado." Com o ID na
  linha, o ramo atualizar o completa (rota `completar`, abaixo).
- Rota `completar` (ramo de atualizar): se o evento do ID é do dono configurado, está em
  rascunho (`status 0`) e tem **0 ocorrências** (por exemplo, a ocorrência foi recusada na
  criação), o fluxo aplica a linha corrigida ao evento mantendo `status: 0`, cria a ocorrência
  que falta (relendo as ocorrências se a resposta não for JSON) e publica no modo `publicar`. A
  resposta é `atualizado` com o `id`. Evento publicado com 0 ocorrências, ou com 2 ou mais,
  continua `erro`.
- Nó do ramo que falha (erro de código) segue com `{ error }` até o `Resultado do envio`; ali a
  linha vira estado desconhecido (seção 5).

## 3. Função pura `mapearLinha(entrada, config)`

Arquivo: `src/mapear-linha.js` (JS puro com JSDoc, para entrar sem transpilar no nó Code do n8n).

- `entrada` é a da seção 1; `config` é:

```text
{
  donoId,           // int
  projetoId,        // int (projeto vinculado)
  seloId,           // int — reservado: a instância do Ceará não tem rota de selo (SONDAGEM-CE.md)
  linguagens,       // string[] — taxonomia válida de linguagem
  classificacoes,   // string[] — classificações etárias válidas
  duracaoPadraoMin  // int — minutos somados à hora inicial quando não há hora final
}
```

Quem define o quê:

- `evento.status`: `criar` sai com `0` (rascunho; o fluxo publica depois da ocorrência);
  `atualizar` sai com `1` no modo `publicar` e **sem a chave `status`** no modo `rascunho` (o
  PATCH não muda a situação do evento: não despublica um evento público).
- `ocorrencia.eventId`: não vem de `mapearLinha`; o fluxo acrescenta depois de criar ou achar o
  evento.
- Colunas lidas: `publicado` (coluna A), `Status`, `Validação`, `Publicar`, `ID no Mapa`, `Nome (até 110 caracteres)`,
  `Nome do Artista`, `Descrição curta (até 900 caracteres)`, `Classificação indicativa`,
  `Área`, `Público`, `Acesso`, `Espaço`, `Data inicial`, `Data final`, `Frequencia`,
  `Hora inicial`, `Hora Final` e, só na frequência `semanal`, `Seg`, `Ter`, `Qua`, `Qui`, `Sex`,
  `Sáb`, `Dom`. Chave ausente em `linha` → `recusar` com `campo` = cabeçalho e mensagem
  `coluna ausente na planilha…`; chave presente com valor vazio é valor vazio (ex.: `Hora Final`
  vazia = inicial + `duracaoPadraoMin`).
- `Hora Final` menor que `Hora inicial` só é aceita como virada da meia-noite se for até 06:00;
  fora disso, erro em `Hora Final`.
- Aba `Espaço`: o ID tem de ser único entre as linhas de mesmo nome. Linha de mesmo nome com ID
  vazio ou não numérico, ou IDs diferentes, é ambiguidade (erro em `Espaço`).
- **Só linha validada segue** (decisão do Lucas, 23/12/2026): `Status` diferente de `Ok` (pontas
  aparadas, sem diferenciar maiúsculas) → `recusar`, com erro no campo `Status`, nos dois modos, com
  ou sem ID, sem nenhuma chamada ao Mapa. Mensagens: `Linha ainda não validada (Status vazio): o
  envio só sai com Status = Ok.` e `Linha com Status "<valor>": o envio só sai com Status = Ok.`
  - A regra lê `Status`, a fonte (lista Ok/Cancelado/Atualizado), e não `Validação`, que é fórmula
    sobre `Status` e falta em 96 linhas da planilha real.
  - A recusa entra na impressão digital: a linha não se repete a cada leitura e volta uma vez quando
    o `Status` vira `Ok`. Linha já enviada que perde o `Ok` volta uma vez, é recusada, e o evento no
    Mapa, o `ID no Mapa` e a coluna A ficam como estão.
- Trava contra duplicata: linha sem `ID no Mapa` é recusada, com erro em `ID no Mapa`, quando a coluna
  A está marcada (`publicado = TRUE`) **ou** quando `Validação` = `PUBLICADO` (pontas aparadas, sem
  diferenciar maiúsculas). Vale nos dois modos. Com as duas condições, sai um erro só, o da coluna A.
  - Motivo, medido na planilha real em 23/12/2026: nas linhas 2 a 1132 a fórmula de `Validação` foi
    trocada pelo texto `PUBLICADO` (1º lote do importador), e 261 delas têm a coluna A desmarcada mas
    estão no Mapa.
- Fora das duas travas, linha com ID segue para atualização e linha sem ID, para criação. `PUBLICADO` com ID
  atualiza.

- Retorno:

```js
{
  acao: "criar" | "atualizar" | "recusar" | "ignorar",
  idEvento: null | int,
  erros: [{ campo, mensagem }],
  evento: null | <objeto do POST /event/index ou PATCH /event/single/{id}>,
  ocorrencia: null | <campos do POST /eventOccurrence/index>,
  busca: null | { nome, data, hora, espacoId }
}
```

- `ignorar` = `Publicar` diferente de `sim`.
- `busca` são os dados para procurar evento igual antes de criar: `nome`, `data` (`AAAA-MM-DD`
  = `startsOn`), `hora` (`HH:MM` = `startsAt`) e `espacoId` (= `spaceId`). Sessões do mesmo nome,
  data e espaço em horas diferentes são eventos diferentes. `busca` é `null` fora de `criar`.

## 4. Configuração fixa do fluxo

- dono (proprietário): `171686`
- projeto: `7203`
- selo: `34`
- duração padrão: `90` minutos

## 5. Gravação na planilha e aba de registro (`src/planejar-gravacao.js`)

Depois do ramo do Mapa (ou direto, para reserva vencida), para cada linha, nesta ordem:

1. **Relê** as colunas de `Eventos` listadas na seção 1 (nó `Reler planilha`).
2. Localiza a linha pelo valor da **reserva** em `Controle do envio`, nunca por nome, data ou posição:
   ele acompanha a linha em edição, ordenação e inserção. Tem de estar em exatamente uma linha; senão
   nada é gravado na aba `Eventos` e o ID fica no registro. Exceção: reserva **vencida** copiada marca
   todas as linhas que a têm, porque nenhuma pode ser reenviada às cegas.

   **ID que já é de outra linha:** se a linha não tinha esse ID (o fluxo adotou um evento igual) e ele
   já está em outra, o ID não é gravado. O resultado `certo` vira `recusado`, com `ID no Mapa:
   repetida da linha X …`, e só essa linha é recusada. Ela não volta sozinha até mudar.
3. Grava com `values:batchUpdate` (`valueInputOption=RAW`), só células dessa linha, em **dois pedidos**.
   A falha de um não impede o outro:
   - `Gravar na linha`: `ID no Mapa` (quando há id e não é `recusado`), `Retorno do envio` e
     `Controle do envio`;
   - `Marcar publicado`, só em `criado` ou `atualizado` no modo `publicar`: coluna A = `TRUE`, e mais
     nada. O modo `rascunho` nunca marca.

   `Validação` é fórmula sobre `Status`
   (`=IF(C="Ok";"Validado";IF(C="";"Sem status";""))`): nenhum pedido a escreve, nem o de restauração.
   Ela também não entra na comparação que diz qual linha é qual depois de um desvio (passo 4).
4. **Relê** de novo (nó `Reler depois de gravar`) e confere. Se uma linha foi inserida ou apagada no
   meio e a gravação caiu em outra, devolve às células atingidas os valores que tinham (nó `Restaurar
   linha`) e acrescenta ao registro uma linha com `Ação` = `restauração`. Depois repete os passos 1 a
   4 **uma vez** (nó `Preparar regravação`), para a linha certa ficar com ID, retorno, controle e
   marca. Nessa segunda vez, sem a reserva na aba, a linha é a que ficou com o retorno e o controle da
   primeira. Não repete se os valores da outra linha não puderam ser devolvidos. Se a linha certa
   continuar reservada, ela não é reenviada e vence em 15 minutos.
5. Acrescenta à aba de registro (`values:append`, `RAW`) uma linha por envio, com o cabeçalho
   `Data e hora`, `Linha`, `Nome (até 110 caracteres)`, `Data inicial`, `Hora inicial`, `Espaço`,
   `Ação`, `ID no Mapa`, `Retorno do envio`, `Observação`. O que a planilha recusou ou não foi
   localizado vai em `Observação`. Crie a aba com esse cabeçalho na linha 1.

O que cada desfecho grava:

| `desfecho`     | `Retorno do envio`                                                                                                                                  | `Controle do envio`                                                                                          | Registro |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------- |
| `certo`        | `<situação> em <quando>; …`                                                                                                                         | impressão do que foi enviado, no estado em que a linha fica (ID novo, coluna A marcada): não reenvia sozinha | sim      |
| `desconhecido` | `falha em <quando>: … estado desconhecido: confira no Mapa antes de reenviar; a linha só volta a ser enviada depois que alguém apagar este retorno` | vazio                                                                                                        | sim      |
| `tentar`       | `erro em <quando>; …; nova tentativa na próxima leitura`                                                                                            | vazio: a leitura seguinte tenta de novo                                                                      | **não**  |

- Linha editada durante o envio: o controle guarda a impressão do que foi enviado, então a leitura
  seguinte reenvia a versão nova com o ID, sem criar outro evento.
- `tentar` não é registrado porque nada foi escrito no Mapa e ele se repete a cada leitura enquanto o
  Mapa estiver fora do ar.
- Também não são registradas as linhas que não chegaram a ser enviadas porque mudaram, estavam
  reservadas ou ficaram sem tempo.
- Reserva vencida e nó do ramo que falhou entram como `desconhecido`. O retorno da vencida lembra que
  o ID pode estar na aba de registro.
- Problema numa linha não interrompe as outras. O que já está na `Observação` do registro dela não se
  repete. O resto (reserva recusada, vencida que a planilha não deixa marcar, registro que falhou) vai,
  depois da última linha, numa linha só da aba de registro, com `Ação` = `falha`. Enquanto o problema
  durar, é uma linha por leitura.

Textos de `Retorno do envio`: `<situação> em <dd/MM/aaaa HH:mm:ss>; id <id>[; <campo>: <mensagem>…][;
aviso: <aviso>…]`, com a hora de `America/Fortaleza`.

## 6. Autenticação do Mapa (JWT)

Token compacto assinado em HMAC (`src/jwt.js`, `assinarToken({ chavePublica, chavePrivada, tm,
alg })`, `alg` aceita `HS256` e `HS512`, padrão `HS256`):

- header: `{"typ":"JWT","alg":alg}`
- payload: `{"tm": String(tm),"pk": chavePublica}`
- base64url sem padding; enviado no header `Authorization`, guardado na credencial do n8n
  `Mapa CE — token do aplicativo`.

## 7. Limites conhecidos

Ficaram abertos na revisão de 23/12/2026:

- **Linha copiada entre a releitura e a gravação (R5).** A cópia leva a reserva, a linha certa é tratada
  como atingida por engano e perde ID, retorno, controle e coluna A. A segunda gravação
  vai para a cópia, que fica com o evento, e a original é recusada como repetida. A janela é de uma
  chamada. Se a hora for corrigida antes da leitura seguinte, podem sair dois eventos públicos.
- **Reserva que cai em outra linha (R7).** Ao liberar, o controle dessa linha fica vazio em vez de voltar
  ao valor anterior. Efeito: uma atualização a mais, sem mudança.
- **Linha enviada apagada e vizinha editada na mesma janela (R8).** A vizinha pode ficar com o ID do outro
  evento e sobrescrevê-lo no envio seguinte.
- **Repetições (R9).** Trocar o modo reenvia as linhas `sim` com ID, nos dois sentidos, e sobrescreve
  correções feitas à mão no Mapa; vale também para rodar o e2e, que exige `rascunho`, depois de o fluxo
  estar em `publicar`. Token do Mapa recusado (401) repete a cada leitura e só aparece no retorno da
  linha. Falha que persiste acrescenta 288 linhas por dia ao registro.
- **Execução manual com o fluxo ativo.** Duas execuções juntas podem criar dois eventos públicos. Não use
  "Execute workflow" sem desativar o fluxo e esperar 5 minutos.
- **Linha copiada durante o envio.** As duas ficam com a reserva, nada é gravado nelas e, em 15 minutos,
  viram estado desconhecido. O ID está na aba de registro.
