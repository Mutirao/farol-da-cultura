# Plano — planilha de programação → n8n → Mapa Cultural do Ceará

- **Estado:** conteúdo aceito pelo Lucas em 23/12/2026; no mesmo dia ele trocou o gatilho, a
  credencial e o lugar do teste (seção "Decisões de 23/12/2026 depois do aceite", que prevalece
  sobre o resto). A parte local está implementada e testada; a escrita ao vivo não começou e depende
  dos portões do T0 que restam.
- **Pedido:** toda vez que a planilha for alterada e a coluna `Publicar` da linha estiver com `sim`,
  enviar o evento pela API do Mapa Cultural CE, passando por um webhook no `n8n.caicara.dev`.
  Linha sem ID do Mapa cria o evento; linha com ID atualiza.

## Objetivo além do pedido

O evento aprovado na planilha aparece na agenda do Farol sem o passo manual de hoje (aba
`Espelho_Mapa` → importador do Mapa). O plano mira o pedido (planilha → Mapa); a agenda segue pela
leitura que já existe da fonte `mapa-cultural-ce` (ADR-0010 D1). O gate final confere o evento em
`findOccurrences` público, que é de onde o Farol lê.

Em verbos: validar a linha, recusar o que duplicaria ou quebraria, gravar evento e ocorrência no
Mapa, devolver o resultado na própria linha.

## Decisões de 23/12/2026 depois do aceite

| Assunto              | O plano dizia                                | Vale agora                                                                                                                                                                                                        |
| -------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gatilho              | Apps Script chama um webhook a cada edição   | o n8n lê a planilha a cada 5 minutos. O segredo do webhook ficaria legível para qualquer editor, que poderia publicar no Mapa como Farol                                                                          |
| Acesso à planilha    | o n8n não teria nenhum                       | credencial OAuth já existente no n8n, `Google Drive account` (gmail do Lucas), em teste e produção. Conta de serviço é a alternativa se o token expirar (7 dias, se o app OAuth está em "Testing")                |
| Onde testar          | numa cópia da planilha                       | na planilha real `[Farol] Mapa de Eventos _ BKP 11/2026`, em modo `rascunho`, com linha sintética `TESTE FAROL — apagar`, esvaziada no fim (uma pessoa exclui a linha vazia) junto com o rascunho apagado no Mapa |
| Colunas e abas       | `Publicar`, `ID no Mapa`, `Retorno do envio` | mais a coluna `Controle do envio` e a aba `Envios do Mapa`, todas na planilha real                                                                                                                                |
| Reenvio              | a cada edição; menu para as pendentes        | só linha cujo conteúdo mudou, no máximo 20 por leitura; o resto fica para a seguinte                                                                                                                              |
| Evento de outro dono | o Mapa negaria o acesso                      | a chave é de administrador e o Mapa **não** nega; é o fluxo que confere o dono 171686 antes de alterar                                                                                                            |

O que cai ou muda nas tarefas:

- **T0:** (b) deixa de ser uma cópia e passa a ser criar as colunas e a aba na planilha real; (d)
  continua. Os `.env` de (a) e (e) já existem em modo 600.
- **T2:** sai o webhook e o segredo dele; fica uma credencial do Mapa e a do Google.
- **T3, T4:** o `e2e.ts` é um só, com criar e atualizar em sequência, por uma linha de teste.
- **T5:** não foi implementada; o Mapa CE não tem rota de selo.
- **T6:** substituída pela leitura periódica (`src/escolher-linhas.js` e `src/planejar-gravacao.js`).
- **Ativação:** é implantar em modo `publicar`, e continua sendo decisão do Lucas.

O desenho, as decisões 1 e 3, as tarefas e os riscos abaixo ficam como foram aceitos, para registro. O
roteiro em vigor está no [README do pacote](../../workers/planilha-mapas-ce/README.md), e a
decisão, no [ADR-0014](../adr/0014-escrita-no-mapa-ce-pela-planilha.md).

## Fatos medidos (23/12/2026)

| Fato                                                                                                                                                                                                                                | Fonte                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `n8n.caicara.dev` responde 200; n8n 2.11.4 em modo fila (pods `n8n`, `n8n-webhook`, 2 workers) no k3s; API pública do n8n habilitada                                                                                                | `curl /healthz`, `kubectl -n n8n`                      |
| Não há chave da API do n8n.caicara.dev guardada na máquina                                                                                                                                                                          | busca em `~/.config`, `~/.hermes/.env`                 |
| `~/.config/mapas-ce-gov-br/.env` tem `MAPAS_PUBLIC_KEY` e `MAPAS_PRIVATE_KEY`; arquivo em modo 644                                                                                                                                  | `ls -la` (valores não lidos)                           |
| Autenticação do Mapas: JWT com `{pk, tm}` assinado com a chave privada, no header `Authorization`; `tm` não é conferido no código da RedeMapas                                                                                      | `redemapas/mapas/src/modules/Apps/JWTAuthProvider.php` |
| Escrita medida no mapas.tec.br: `POST /event/index` (JSON, `terms.linguagem` obrigatório), `POST /eventOccurrence/index` (form-urlencoded, campos na raiz), `PATCH /event/single/{id}` publica; rascunho não aparece na API pública | `docs/evidencias/mapas-tec-br-smoke-t1.md`             |
| Aba `Eventos`: 3.516 linhas, 30 colunas (checkbox sem nome na coluna A + as 29 do `mapas-eventos-v1`). **Não existe coluna `Publicar` nem coluna de ID do evento**                                                                  | export CSV da planilha                                 |
| Coluna A = "publicado" (a aba `Consulta` filtra `A = FALSE` e `Validação = 'Validado'`). 2.913 linhas com A marcado, 1.131 com `PUBLICADO`, todas sem ID                                                                            | idem                                                   |
| Aba `Espaço`: 1.320 linhas, 1.312 com ID no Mapa, 58 nomes repetidos. 263 eventos apontam para espaço que não está na aba                                                                                                           | idem                                                   |
| Aba `Configuração`: selo 34, dono 171686, projeto 7203. `Espelho_Mapa` usa hora final = inicial + 1h30 quando a planilha não tem hora final                                                                                         | idem                                                   |
| Sujeira real nos dados: 95 linhas com hora na coluna `Data final`, 6 com `A confirmar` na hora, datas em `dd/mm/aa` e `dd/mm/aaaa`, `livre`/`Livre`, classificação `19 anos`                                                        | idem                                                   |

**Não medido:** o contrato de escrita na instância do Ceará (só no mapas.tec.br); o que a chave
pode controlar (agente 171686, projeto 7203, selo 34); quem pode editar a planilha; o limite de
tempo do `UrlFetchApp`. O T1 mede os dois primeiros; os outros dois estão no T0 e no T6.

## Desenho (como aceito; o gatilho foi trocado)

```
edição na aba Eventos
  → Apps Script (gatilho instalável onEdit; trava com LockService)
  → POST https://n8n.caicara.dev/webhook/farol-planilha-mapa-ce  (segredo no header)
  → n8n: valida e mapeia a linha → Mapa CE: rascunho → ocorrência → publica
  ← resposta JSON { id, situacao, erros[] }
  → Apps Script grava `ID no Mapa`, `Retorno do envio` e marca a coluna A
```

Decisões do rascunho (cada uma pode ser trocada antes do aceite):

1. **Quem dispara é o Apps Script, não o gatilho de Google Sheets do n8n.** O gatilho do n8n é
   por sondagem, exige credencial Google dentro do n8n e não diz qual linha mudou. Com o Apps
   Script a chamada é síncrona e é ele que escreve a resposta na linha, então o n8n não precisa de
   acesso nenhum à planilha.
2. **A chave privada não entra no n8n.** Um script local assina o token e grava no n8n uma
   credencial "Header Auth" com o `Authorization` pronto; credencial é cifrada e não aparece nos
   dados de execução. Depende de o Ceará também não conferir `tm` (T1 mede). Se conferir, o
   reserva é o nó JWT do n8n com credencial HS256 e a execução configurada para não salvar dados.
3. **Três colunas novas no fim da aba `Eventos`:** `Publicar`, `ID no Mapa`, `Retorno do envio`.
4. **Criação em três passos:** rascunho → ocorrência → publicar. Se a ocorrência falhar, o evento
   fica em rascunho e o ID volta para a linha com o erro.
5. **Trava contra duplicata:** linha sem `ID no Mapa` é recusada se a coluna A estiver marcada ou se
   `Validação` mostrar `PUBLICADO` (já foi publicada pelo importador). Depois de criar ou atualizar no
   modo `publicar`, o fluxo marca só a coluna A, o que tira a linha da `Consulta` (filtro
   `A = FALSE`) e do envio manual. `Validação` é fórmula sobre `Status` e não é escrita (decisão do
   Lucas, 23/12/2026).
6. **Dono, projeto e selo ficam fixos no fluxo do n8n**, não lidos da aba `Configuração`: quem
   edita a planilha não muda para onde o evento vai.
7. **Paridade com o `Espelho_Mapa`:** subtítulo = `Nome do Artista`, linguagem = `Área`, tags =
   `Público`, preço = `Acesso`, hora final ausente = inicial + 1h30, espaço resolvido pelo nome na
   aba `Espaço`.
8. **Código em `farol-da-cultura/workers/planilha-mapas-ce/`** (pacote `@farol/planilha-mapas-ce`,
   vitest e biome do monorepo). O mapeamento é JS puro com JSDoc para entrar sem transpilar no nó
   Code; o JSON do fluxo é gerado a partir dele.
9. **Só linha validada é enviada** (decisão do Lucas, 23/12/2026, depois do aceite): `Status` diferente
   de `Ok` é recusado no campo `Status`, em qualquer modo, com ou sem ID, sem chamar o Mapa.

## Fora do escopo

- Preencher o ID das 1.131 linhas já publicadas (elas ficam recusadas até alguém informar o ID).
- Criar ou corrigir espaços, agentes e projetos no Mapa; apagar eventos no Mapa.
- Eventos recorrentes com regra própria além do que as colunas `Frequencia`/dias já dizem.
- Mexer no `raspagem-farol` e no CSV de 29 colunas (congelados pelo ADR-0010 D7).
- Mudar o deploy do n8n (Helm, variáveis de ambiente).

## Tarefas

Comandos rodam em `farol-da-cultura/`; `P` = `pnpm --filter @farol/planilha-mapas-ce`.

| ID     | Depende  | O que entrega                                                                                                                                                                                                                                                                                                                    | Arquivos que escreve                                                                                                                                                                                                           | Pronto quando (juiz)                                                                                                                                                                                                                                                                                                              |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **T0** | —        | Portões humanos: (a) chave da API do n8n.caicara.dev em `~/.config/n8n-caicara/.env`, modo 600; (b) cópia da planilha para homologação com as 3 colunas novas; (c) autorização para criar e apagar 1 rascunho de teste no Mapa CE; (d) conferir quem tem permissão de edição na planilha real; (e) `chmod 600` no `.env` do Mapa | nenhum no repo                                                                                                                                                                                                                 | Lucas responde os cinco itens (humano)                                                                                                                                                                                                                                                                                            |
| **T1** | T0c, T0e | Sondagem do contrato do Ceará: assinatura do token, header aceito, token com `tm` antigo, o que a chave controla (agente 171686, projeto 7203, selo 34), campos obrigatórios e taxonomia de `linguagem`; ciclo rascunho → ocorrência → apagar                                                                                    | `workers/planilha-mapas-ce/{package.json,tsconfig.json,vitest.config.ts,biome.json}`, `src/jwt.js`, `scripts/sondar-contrato.js`, `test/jwt.test.js`, `test/fixtures/ce-*.json`, `docs/evidencias/mapa-cultural-ce-escrita.md` | `P test` passa `jwt.test.js` (assinatura confere com vetor HS256 conhecido); `node scripts/sondar-contrato.js --rascunho` sai 0, o rascunho não aparece em `/api/event/find` público e termina apagado (API do Mapa)                                                                                                              |
| **T2** | T1, T0a  | Esqueleto implantável: webhook com segredo → chamada autenticada ao Mapa → resposta. Inclui montar o JSON do fluxo, implantar pela API do n8n e criar as duas credenciais sem imprimir valores                                                                                                                                   | `n8n/fluxo.modelo.json`, `scripts/montar-fluxo.js`, `scripts/implantar.js`, `scripts/verificar-segredos.js`                                                                                                                    | `curl` sem segredo → 401/403; com segredo → 200 com o ID do usuário da chave (n8n + Mapa); `node scripts/verificar-segredos.js` sai 0: nenhum valor do `.env` nem token em `n8n/` ou no git                                                                                                                                       |
| **T3** | T2       | Fatia **criar**: linha válida sem ID vira evento com ocorrência, projeto e dono; linha inválida volta com erro por campo e nada é enviado; antes de criar, procura evento do mesmo dono com mesmo nome, data e espaço e adota o ID                                                                                               | `src/mapear-linha.js`, `test/mapear-linha.test.js`, `test/fixtures/linhas-*.json`, `n8n/fluxo.modelo.json`, `scripts/e2e.js`                                                                                                   | `P test`: casos nomeados abaixo; `node scripts/e2e.js criar` (modo `rascunho`) recebe um ID, lê o evento autenticado com nome, espaço, data e hora certos, repete o envio e recebe o mesmo ID, e apaga (API do Mapa)                                                                                                              |
| **T4** | T3       | Fatia **atualizar**: linha com ID altera o evento e a ocorrência única; evento com 0 ou 2+ ocorrências devolve erro pedindo ajuste manual; ID de evento de outro dono devolve erro sem tentar criar                                                                                                                              | os de T3                                                                                                                                                                                                                       | `node scripts/e2e.js atualizar` cria, altera nome e hora, lê de volta os valores novos e apaga; `P test` cobre os dois erros                                                                                                                                                                                                      |
| **T5** | T4       | Fatia **selo e imagem**: aplica o selo 34 e sobe o avatar a partir de `Link para imagem de Divulgação`; falha aqui vira aviso em `erros[]` e não desfaz o evento. Se o T1 mostrar que a chave não aplica o selo, a fatia fica só com a imagem e a lacuna vai para a evidência                                                    | os de T3                                                                                                                                                                                                                       | `node scripts/e2e.js selo-imagem` lê o evento com selo e avatar; com URL de imagem quebrada o evento continua criado e a resposta traz o aviso                                                                                                                                                                                    |
| **T6** | T4       | Apps Script: gatilho de edição envia as linhas editadas com `Publicar = sim` (sem diferenciar maiúsculas e espaços), uma por vez sob trava, no máximo 20 por edição; grava ID, retorno e a coluna A; item de menu para reenviar as pendentes                                                                                     | `apps-script/Codigo.gs`, `test/apps-script.test.js`                                                                                                                                                                            | `P test` cobre as funções puras (quais linhas enviar, montagem do corpo, o que gravar para cada resposta); na cópia da planilha, em modo `rascunho`, Lucas ou revisor digita `sim` e vê o ID na linha e o rascunho no Mapa, edita o nome e vê a alteração, e vê a recusa numa linha com A marcado e sem ID (humano + API do Mapa) |
| **T7** | T1       | Registro da decisão e operação: ADR novo (escrita no Mapa CE pela planilha, com chave de aplicativo; complementa ADR-0010, que hoje não autoriza escrita em instância) e roteiro (instalar o gatilho, trocar a chave, desligar, o que cada mensagem de retorno significa)                                                        | `docs/adr/0014-escrita-no-mapa-ce-pela-planilha.md`, `docs/README.md`, `workers/planilha-mapas-ce/README.md`                                                                                                                   | `pnpm lint` passa; Lucas marca o ADR como aceito ou devolve (humano)                                                                                                                                                                                                                                                              |
| **T8** | T1–T7    | **Gate de verificação**, rodado por quem não implementou: `pnpm lint`, `P typecheck`, `P test`, os três `e2e` em modo `rascunho`, `verificar-segredos`, leitura da última execução no n8n para confirmar que não há token nem chave nos dados salvos, e revisão de código (`omh-code-review`)                                    | nenhum (achado vira tarefa `T9+` com seu próprio critério)                                                                                                                                                                     | todos os comandos saem 0 e a revisão não tem achado aberto; no máximo duas rodadas de correção, depois os achados abertos são relatados                                                                                                                                                                                           |

Casos de `mapear-linha.test.js` (T3): data `dd/mm/aa` e `dd/mm/aaaa`; hora na coluna `Data final`
→ erro; hora `A confirmar` → erro; hora final ausente → +1h30; `livre` → `Livre`; classificação
fora da lista → erro; `Área` `Festival`, `Saúde` ou `Economia Criativa` → linguagem `Outros`
(decisão do Lucas, 23/12/2026); outra `Área` fora da taxonomia do T1 → erro; espaço sem linha na aba, sem ID ou com
nome repetido → erro; coluna A marcada sem ID → recusa; `Publicar` diferente de `sim` → nada a
fazer; nome acima de 110 e descrição acima de 900 → erro.

**Ativação (depois do T8, decisão do Lucas):** instalar o gatilho na planilha real com o modo
`publicar`. Não faz parte do gate.

## Review Focus

| #   | Entrada ou falha que nenhum teste acima cobre sozinho                                                               | Comportamento esperado                                                                                                             | Dona |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1   | O Mapa cria o evento, mas a resposta não chega à planilha (tempo esgotado no Apps Script ou n8n fora do ar no meio) | A linha fica sem ID com retorno de erro; o reenvio encontra o evento pela busca de nome + data + espaço e adota o ID, sem duplicar | T3   |
| 2   | Duas edições seguidas na mesma linha antes de o ID voltar                                                           | A segunda espera a trava, lê o ID já gravado e atualiza                                                                            | T6   |
| 3   | Alguém ordena ou insere linhas entre o envio e a gravação da resposta                                               | O script confere nome e data na linha antes de gravar; se não bater, não grava nada e registra o ID no log do script               | T6   |
| 4   | Colagem de `sim` em centenas de linhas de uma vez                                                                   | Envia 20, marca o resto como `aguardando`; o item de menu envia o restante                                                         | T6   |
| 5   | Linha com o ID de um evento de outro dono                                                                           | O fluxo confere o dono 171686 antes de alterar (a chave é de administrador) e devolve o erro sem cair no caminho de criação        | T4   |

## Riscos e pendências

- **Quem pode editar a planilha pode publicar no Mapa oficial.** A planilha abre por link sem
  login (o export CSV respondeu 200). Se a edição também for aberta, a coluna `Publicar` precisa de
  proteção de intervalo para pessoas nomeadas antes da ativação (T0d).
- **Token sem validade.** Se o Ceará não confere `tm`, o token guardado no n8n vale até a chave
  ser trocada no Mapa. O roteiro (T7) descreve a troca.
- **n8n no homelab.** Se cair, a linha recebe o erro e pode ser reenviada; não há fila.
- **Testes escrevem na instância oficial**, sempre como rascunho e apagando no fim. Depende do T0c.
- **ADR-0010** diz que não autoriza escrita em nenhuma instância; o T7 registra a mudança e o
  aceite é do Lucas.

## Alternativas descartadas

- Gatilho de Google Sheets do n8n (sondagem; credencial Google no n8n; não aponta a linha).
- Assinar o JWT num nó Code com `crypto` (exige mudar variáveis do deploy do n8n).
- Reaproveitar o importador pela aba `Espelho_Mapa` (continua manual e não devolve ID).
- Ler dono, projeto e selo da aba `Configuração` (qualquer editor redirecionaria a escrita).
