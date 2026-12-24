# ADR-0014: Escrita no Mapa Cultural do Ceará a partir da planilha de programação

- **Status:** Proposto. O aceite é do Lucas. O [plano de 23/12/2026](../plans/2026-12-23-plano-planilha-n8n-mapa-ce.md) teve o conteúdo aprovado por ele, mas isso não aprova este ADR nem autoriza escrita. O código e os testes locais existem em [`workers/planilha-mapas-ce`](../../workers/planilha-mapas-ce/README.md). Em 23/12/2026, com autorização do Lucas, o fluxo foi implantado no n8n em modo `rascunho` e o `e2e.ts` passou na planilha real: criou, atualizou e apagou um rascunho de teste no Mapa. Depois o fluxo foi desativado e, no mesmo dia, às 23:00, por decisão do Lucas, **ligado em modo `publicar`**. Na primeira tentativa, o auxiliar do e2e inseriu a linha de teste no topo da aba `Eventos`, porque o `append` usava só a célula A1. A aba foi restaurada e conferida com a cópia salva antes do teste, valores e fórmulas, e o `append` foi corrigido no e2e e no registro do fluxo. O gatilho foi trocado em 23/12/2026, antes de qualquer implantação (seção "Troca do gatilho").
- **Data:** 2026-12-23
- **Decisores:** _______________________ (pendente: Lucas)
- **Requisitos:** tarefa T7 do plano de 23/12/2026
- **Referências:** [ADR-0010](0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md), [ADR-0009](0009-ecossistema-institucional.md), [plano de 23/12/2026](../plans/2026-12-23-plano-planilha-n8n-mapa-ce.md), [contrato do pacote](../../workers/planilha-mapas-ce/CONTRATO.md), [sondagem do Mapa CE](../../workers/planilha-mapas-ce/SONDAGEM-CE.md), [smoke T1 do mapas.tec.br](../evidencias/mapas-tec-br-smoke-t1.md).

## Contexto

Hoje a programação aprovada na planilha Google (aba `Eventos`) chega ao Mapa Cultural do
Ceará por um caminho manual. A aba `Espelho_Mapa` converte as linhas para o formato do
importador do Mapa, e alguém roda o importador. O ID do evento criado não volta para a
planilha: nenhuma das 1.131 linhas marcadas `PUBLICADO` tem ID. Os eventos entram no Mapa
como do agente 171686, "Farol da Cultura". O ADR-0010 contou 73 deles numa janela de 62 dias.

O ADR-0010 D1 faz do Mapa a única entrada da agenda: o Farol lê a API pública da instância
e não aceita outro caminho. A seção "Limites de autorização" desse ADR diz que ele **não
autoriza escrita em nenhuma instância**. A única exceção registrada é o smoke de 13/12 no
mapas.tec.br, feito por decisão humana. Escrever no Mapa do Ceará por automação exige,
portanto, uma decisão nova.

Fatos que mudaram desde o ADR-0010:

- Existe uma chave de aplicativo do Mapa CE na máquina (`~/.config/mapas-ce-gov-br/.env`).
  Os valores não aparecem neste repositório.
- O contrato de escrita da instância do Ceará foi medido em 23/12/2026 por sondagem manual
  do coordenador, autorizada pelo Lucas. Os rascunhos de teste foram apagados e o registro
  está em [`SONDAGEM-CE.md`](../../workers/planilha-mapas-ce/SONDAGEM-CE.md):
  - o JWT vai em `Authorization` sem `Bearer`, e o `tm` não é conferido, então o token vale
    até a chave ser trocada;
  - a ocorrência é criada pela rota web `POST /eventOccurrence/index`, em formulário e com
    `X-Requested-With`. Uma resposta 404 criou a ocorrência mesmo assim;
  - não há rota de selo;
  - a chave da rodada é de **administrador da instância**, com `@control` sobre todos os
    eventos, inclusive de outros donos.
- O rascunho (`status: 0`) não aparece no `find` público. Existe, portanto, controle de
  rascunho no Ceará. O ADR-0010 recusou "scrapers gravando direto no Mapa do Ceará" porque
  esse controle não existia e porque o Farol não é dono da base.

## Decisão

**A planilha de programação passa a escrever no Mapa Cultural do Ceará, como o agente
171686 e no projeto 7203, por um fluxo n8n que lê a planilha a cada 5 minutos, só nas linhas
marcadas `Publicar = sim`.** O Farol continua lendo o Ceará pela API pública, como no ADR-0010 D1.

As oito decisões do plano, com o gatilho já trocado:

1. **Quem dispara é o próprio n8n.** A cada 5 minutos o fluxo lê as abas `Eventos` e `Espaço`,
   envia no máximo 20 linhas em que mudou o que iria ao Mapa desde o último envio e grava o
   retorno na própria linha. Os envios também vão para a aba `Envios do Mapa`; sem ela, nada é
   enviado.
2. **A chave privada não entra no n8n.** Um script local assina o token e grava no n8n uma
   credencial de header (`Authorization` pronto). Esse caminho depende de o Ceará não conferir
   `tm`, o que a sondagem confirmou. O reserva previsto no plano (assinar no n8n) não é
   necessário.
3. **A aba `Eventos` ganha quatro colunas no fim:** `Publicar`, `ID no Mapa`, `Retorno do envio`
   e `Controle do envio`. A última guarda a impressão digital do que foi ao Mapa. Antes de cada
   envio, ela recebe uma reserva, que o fluxo relê e confirma; sem confirmação, nada é enviado.
   É pela reserva que o fluxo acha a linha na hora de gravar o retorno.
4. **A criação tem três passos:** rascunho, ocorrência e publicação. Se um passo falha depois
   do rascunho, o evento fica em rascunho e o ID volta para a linha junto com o erro. O envio
   seguinte com esse ID completa o rascunho.
5. **Trava contra duplicata.** Linha sem `ID no Mapa` é recusada quando a coluna A está marcada
   **ou** quando `Validação = PUBLICADO`, porque já foi publicada pelo importador (seção "Achado:
   `Validação` e a coluna A"). ID repetido em mais de uma linha é recusado na
   cópia; a linha dona do ID, decidida pelo `Controle do envio`, segue aceitando correções. Se as
   duas mudam entre duas leituras, as duas são recusadas. Linha com ID atualiza; linha sem ID cria. Antes
   de criar, o fluxo procura evento do mesmo dono com mesmo nome, data, hora e espaço e adota o
   ID que encontrar. Depois de criar ou atualizar no modo `publicar`, ele marca só a coluna A;
   `Validação` é fórmula sobre `Status` e o fluxo nunca a escreve.
6. **Dono, projeto e selo ficam fixos no fluxo** (171686, 7203, 34), e não são lidos da aba
   `Configuração`. Assim, quem edita a planilha não muda o destino. Como o Ceará não tem rota
   de selo, o selo 34 não é aplicado e cada resposta `criado` traz um aviso. Antes de qualquer
   PATCH, o fluxo confere `owner == 171686`, porque a chave alcança eventos de outros donos.
7. **Os dados enviados são os mesmos do `Espelho_Mapa`:** subtítulo = `Nome do Artista`,
   linguagem = `Área`, tags = `Público`, preço = `Acesso`, hora final ausente = inicial + 90
   minutos, espaço resolvido pelo nome na aba `Espaço`. Quando a `Área` não está na
   taxonomia do Ceará, o fluxo recusa a linha e não inventa equivalência. A exceção são
   `Festival`, `Saúde` e `Economia Criativa`, que vão como `Outros` por decisão do Lucas em
   23/12/2026.
8. **O código fica em `workers/planilha-mapas-ce`** (`@farol/planilha-mapas-ce`). O
   mapeamento é JS puro com JSDoc. O `n8n/fluxo.json` é gerado a partir dele, então o nó Code
   roda o mesmo arquivo que os testes exercitam.

### Achado: `Validação` e a coluna A (23/12/2026)

Medido na planilha real:

- `Validação` é fórmula sobre `Status`: `=IF(C="Ok";"Validado";IF(C="";"Sem status";""))`. Ela nunca
  produz `PUBLICADO`.
- Nas linhas 2 a 1132 alguém trocou a fórmula pelo texto `PUBLICADO`. É o primeiro lote do
  importador.
- 261 dessas linhas têm a coluna A desmarcada, mas estão no Mapa. Só com a trava da coluna A, um
  `sim` nelas passaria pela trava e poderia duplicar o evento.

Decisões do Lucas, no mesmo dia: a trava passa a olhar as duas colunas, e o fluxo marca só a coluna A,
porque escrever em `Validação` apagaria a fórmula.

### Só linha validada é enviada (23/12/2026)

Decisão do Lucas: linha com `Publicar = sim` só vai ao Mapa com `Status` = `Ok` (sem diferenciar
maiúsculas, pontas aparadas). Com `Status` vazio, `Cancelado`, `Atualizado` ou outro valor, ela é
recusada com erro no campo `Status`, em qualquer modo, com ou sem ID, sem nenhuma chamada ao Mapa.

A regra lê `Status`, e não `Validação`, porque `Validação` é fórmula sobre `Status` e falta em 96
linhas. Na planilha real, em 23/12/2026, `Status` é `Ok` em 3.182 linhas e vazio em 334.

Consequência: uma linha já publicada que perde o `Ok` deixa de ser atualizada, mas o evento continua no
Mapa como estava. O fluxo não despublica nem apaga.

### Troca do gatilho (23/12/2026)

O plano aceito previa um Apps Script na planilha chamando um webhook no n8n a cada edição. O Lucas
trocou esse desenho no mesmo dia, antes de qualquer implantação.

**Motivo:** o segredo do webhook ficaria nas propriedades do script, legíveis por qualquer editor da
planilha. Com ele, um editor poderia chamar o webhook direto e publicar no Mapa como Farol, sem
passar pela planilha nem deixar rastro nela. Na leitura periódica não há endereço público de entrada
nem segredo na planilha.

**O que se perde:** o envio deixa de ser imediato (a linha espera a próxima leitura) e o n8n passa a
ter acesso de edição à planilha.

**Credencial do Google.** Em teste e em produção, o fluxo usa a credencial OAuth que já existe no
n8n, `Google Drive account`, do gmail do Lucas. Riscos aceitos com essa escolha:

- se o app OAuth for externo e estiver com o status "Testing", o Google
  [expira o refresh token em 7 dias](https://developers.google.com/identity/protocols/oauth2#expiration)
  e a leitura para. O status desse app não foi conferido;
- essa falha não deixa aviso na planilha: sem acesso o fluxo não consegue registrá-la. Ela só
  aparece como execução com erro na lista do n8n;
- a credencial é de uma conta pessoal, e quem edita fluxos nesse n8n pode usá-la com o alcance que
  ela tiver.

A alternativa documentada é uma **conta de serviço** do Google com acesso só a esta planilha. O
`implantar.ts` já aceita as duas.

**Sem cópia de teste.** O fluxo roda direto na planilha real. O teste ao vivo é em modo `rascunho`,
com uma linha sintética `TESTE FAROL — apagar`. No fim, o rascunho no Mapa é apagado e as células da
linha são esvaziadas. O teste não remove linhas da planilha real: a linha vazia fica para uma pessoa
excluir. Antes de escrever, ele salva as abas num arquivo local, que também precisa ser apagado à mão.

### Exceção ao ADR-0009

O ADR-0009 (item 4) veda fundir registros por título e local. A adoção do ID de um evento existente
com mesmo nome, data, hora e espaço é uma exceção restrita a essa regra: vale só para eventos do
próprio dono 171686, só na criação por este fluxo e só para não duplicar um envio anterior. Com dois
ou mais iguais, o fluxo não escolhe: devolve erro com os IDs. A regra estava no plano que o Lucas
aceitou, e nada muda na sincronização da agenda.

### Divergência conhecida com o ADR-0010 D6

O ADR-0010 D6 trata fim não informado como **fim desconhecido** (`duration 0`, `fim` nulo). Este fluxo
grava hora final = inicial + 90 minutos quando a planilha não traz `Hora Final`, porque é o que a aba
`Espelho_Mapa` faz hoje. A agenda do Farol vai ler esse horário como informado, sem saber que foi
presumido. Mudar isso exige mudar também o `Espelho_Mapa`, ou os dois caminhos passam a divergir.

### O que muda em relação ao ADR-0010

- **Limites de autorização.** Se aceito, este ADR abre **uma** exceção à frase "não autoriza
  escrita em qualquer instância". Ela vale só para o Mapa do Ceará, só como agente 171686 e
  projeto 7203, e só por este fluxo, depois dos portões da seção abaixo. Qualquer outra
  escrita em instância continua não autorizada.
- **Alternativa "scrapers gravando direto no Mapa do Ceará".** Continua recusada. Aqui não há
  scraper: cada linha é programação revisada por pessoas na planilha, que já ia para o Ceará
  pelo importador com o mesmo dono. A automação troca o passo manual. A fonte do dado é a
  mesma.
- **Sem mudança:** D1 (o Mapa é a única entrada da agenda), D2 (scrapers enfileiram no
  mapas.tec.br), D3 (a procedência "Agenda Farol" continua vindo do dono 171686) e D7 (a
  raspagem e o CSV de 29 colunas continuam congelados).

## Consequências

- O evento aprovado na planilha chega ao Mapa, e daí à agenda do Farol, sem o passo manual.
  O ID volta para a linha, e editar a linha depois atualiza o evento em vez de duplicar.
- **Quem pode editar a planilha passa a poder publicar no Mapa oficial.** A planilha abre por
  link sem login. Antes da ativação, a coluna `Publicar` precisa de proteção de intervalo
  para pessoas nomeadas. A troca do gatilho fechou o atalho do segredo, não este caminho.
- **O token não tem validade.** Ele vale até a chave ser trocada no Mapa. O roteiro do pacote
  descreve a troca.
- **A chave é de administrador da instância.** A conferência do dono reduz o risco, mas não o
  elimina. A recomendação é gerar uma chave do usuário do agente "Farol da Cultura".
- **O n8n roda no homelab.** Se cair, nada é enviado até voltar, e a leitura seguinte pega as
  linhas pendentes. O fluxo pede ao n8n que não guarde execuções, para não copiar a planilha para
  o banco dele. Em modo fila, o n8n 2.11 guarda mesmo assim as que terminam em erro ou por corte de
  tempo. Por isso a leitura registra os problemas na aba `Envios do Mapa` e termina em sucesso, e as
  releituras trazem só a linha e as colunas usadas. Na simulação, uma execução guardada ficou entre
  8 e 45 MB. A falha de uma leitura inteira vai para a aba `Envios do Mapa`, se a planilha estiver
  acessível.
- **Trocar o modo de `rascunho` para `publicar` publica o que já foi enviado.** Toda linha com
  `Publicar = sim` e ID é reenviada e vai ao ar, sem outra ação de ninguém. As linhas com `sim`
  precisam ser revistas antes da troca.
- **Escrita sem confirmação não é reenviada às cegas.** Quando o retorno diz estado
  desconhecido, a linha só volta a ser enviada depois que alguém apagar esse retorno. O mesmo
  vale para o envio cortado no meio, cuja reserva vence em 15 minutos.
- **Resta uma janela pequena de envio duplo.** O Google Sheets não tem gravação condicional: duas
  execuções no mesmo instante ainda podem reservar a mesma linha.
- Os dois caminhos convivem: `Espelho_Mapa` e importador continuam para quem não usar a
  coluna `Publicar`. As 1.131 linhas já publicadas, que não têm ID, são recusadas até alguém
  informar o ID.
- Os testes ponta a ponta escrevem na instância oficial, sempre como rascunho e apagando no
  fim.

## Alternativas consideradas

- **Apps Script chamando um webhook no n8n:** era o desenho do plano. Recusado em 23/12/2026
  porque expunha o segredo do webhook a todo editor da planilha.
- **Nó de gatilho do Google Sheets do n8n:** também funciona por sondagem. O fluxo lê a API do
  Sheets direto porque precisa da impressão digital por linha, do teto de 20 e dos valores como
  aparecem na tela.
- **Cópia da planilha para homologação:** estava no plano. O Lucas preferiu testar na planilha
  real em modo `rascunho`.
- **Assinar o JWT num nó Code com `crypto`:** exige mudar variáveis do deploy do n8n.
- **Continuar pelo importador e pela aba `Espelho_Mapa`:** segue manual e não devolve o ID.
- **Ler dono, projeto e selo da aba `Configuração`:** qualquer editor da planilha poderia
  redirecionar a escrita.

## Limites de autorização

Se aceito, este ADR autoriza o código e a documentação do pacote e a escrita no Mapa do
Ceará descrita acima. Cada passo abaixo continua dependendo de decisão humana explícita, nesta
ordem:

1. Os portões que restam do T0: criar as quatro colunas e a aba `Envios do Mapa` na planilha
   real, saber quem a edita e proteger a coluna `Publicar`.
2. A implantação no n8n em modo `rascunho` (credencial do Mapa e fluxo ligado à credencial do
   Google) e a ativação nesse modo.
3. O teste ao vivo com a linha sintética, que escreve na planilha real e na instância oficial
   e limpa o que criou.
4. A ativação em modo `publicar`, que continua sendo decisão do Lucas e publica os rascunhos das
   linhas com `sim`.

**Não autoriza:** escrita em outra instância ou como outro dono; apagar eventos que não
sejam os de teste; preencher em lote o ID das linhas já publicadas; mudar o deploy do n8n;
nem `db push` ou deploy do app, do painel ou da função de borda.

## Pendências

Decisões do Lucas:

1. Aceitar ou devolver este ADR.
2. Trocar a chave de administrador por uma do usuário do agente "Farol da Cultura".
3. Conferir o status do app OAuth do Google. Se estiver em "Testing", publicá-lo ou passar para
   a conta de serviço.
4. Quem implanta o fluxo e por qual meio. O coordenador pode fazer isso via kubectl, com
   autorização do Lucas, em vez de `scripts/implantar.ts`.

Lacunas não medidas, a medir nos passos 2 e 3 acima:

- se a credencial OAuth tem escopo para gravar na planilha;
- o laço de linhas, o descarte da leitura que começa mais de 30 s atrasada e o corte de 200 s por
  execução com o n8n em modo fila;
- a rota que completa um rascunho sem ocorrência, que o teste ao vivo não cobre;
- a rota de editar ocorrência (`POST /eventOccurrence/edit/{id}`);
- ocorrência semanal: `frequency: weekly` com `until`, `day[...]` em formulário e se o índice
  do dia começa no domingo;
- a duração quando a hora final é menor que a inicial (virada da meia-noite);
- `status=GTE(0)` com `@permissions=view` trazendo rascunho e publicado juntos, e
  `name=EQ(...)` com vírgula ou parênteses no nome;
- o formato de `owner` e de `rule` nas leituras autenticadas;
- se a API do n8n 2.11 aceita os PATCH e PUT de credencial e fluxo do `implantar.ts`;
- se o n8n apaga em modo fila as execuções que terminam em sucesso, e o tamanho real das que
  terminam em erro;
- a imagem de divulgação (fatia T5 do plano), que não foi implementada.
