# Sondagem do Mapa Cultural CE — contrato de escrita medido (23/12/2026)

Medido ao vivo pelo coordenador da rodada, com autorização do Lucas (rascunhos de teste, apagados
no fim). Chave: `~/.config/mapas-ce-gov-br/.env` (valores nunca impressos). A limpeza está no
rodapé. Este arquivo é a fonte oficial do contrato de escrita para o pacote; o que vier a ser
remedido atualiza aqui.

## Autenticação

| Teste                              | Resultado                                     |
| ---------------------------------- | --------------------------------------------- |
| JWT em `Authorization` sem prefixo | 200 ✓ (é o formato aceito)                    |
| `Authorization: Bearer <jwt>`      | **401** — Bearer NÃO é aceito nesta instância |
| HS256 e HS512                      | 200 ✓                                         |
| Assinatura errada                  | 401 ✓                                         |
| `tm` com 30 dias de idade          | 200 ✓ (validade não é conferida)              |

O token é aceito sem validade: assinado uma vez, vale até a chave ser trocada. Payload
`{tm, pk}` com `pk` = `MAPAS_PUBLIC_KEY`, HMAC com `MAPAS_PRIVATE_KEY`.

**O alcance da chave é de administrador da instância**: o usuário dono dela (agente "Uirá Porã",
id 4) tem `@control` sobre os 20.237 eventos, inclusive de outros donos. O fluxo confere
`owner == 171686` antes de qualquer PATCH. Pendência recomendada: gerar uma chave menor, do usuário
do agente "Farol da Cultura".

## Rotas medidas

| Operação                        | Rota e formato                                                                                                                                                | Resultado                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Criar evento                    | `POST /event/index`, JSON                                                                                                                                     | 200, devolve o `id`. Aceitou `name`, `subTitle`, `shortDescription`, `classificacaoEtaria`, `terms.linguagem`, `terms.tag`, `status: 0`, `ownerId: 171686`, `projectId: 7203` |
| Ver rascunho                    | `GET /api/event/find` com `@permissions=view` **e** `status=EQ(0)`                                                                                            | o rascunho só aparece com os dois; sem filtro de status o `find` exclui rascunho                                                                                              |
| Criar ocorrência                | `POST /eventOccurrence/index` (rota web, **não** `/api/`), `application/x-www-form-urlencoded`, campos na raiz, **header `X-Requested-With: XMLHttpRequest`** | 200, devolve o `id`. Sem o header → 404 HTML                                                                                                                                  |
| Listar ocorrências de um evento | `GET /api/eventOccurrence/find?@select=id,rule,status&eventId=EQ(<id>)` (autenticado)                                                                         | 200, inclui rascunhos                                                                                                                                                         |
| Atualizar evento                | `PATCH /event/single/{id}`, JSON                                                                                                                              | 200; renomear e mudar `status` funcionam, com ou sem o header                                                                                                                 |
| Publicar                        | `PATCH /event/single/{id}` com `status: 1`                                                                                                                    | aparece no `find` público na hora                                                                                                                                             |
| Despublicar                     | mesmo PATCH com `status: 0`                                                                                                                                   | volta a rascunho                                                                                                                                                              |
| Apagar ocorrência               | `DELETE /eventOccurrence/single/{id}` com o header                                                                                                            | 200 `true`                                                                                                                                                                    |
| Apagar evento                   | `DELETE /event/single/{id}` com o header                                                                                                                      | 200 `true`; evento vai para a lixeira (`status: -10`) e sai do `find` público                                                                                                 |
| Selo                            | `POST /sealrelation/create` e variantes (camel, `/api/`)                                                                                                      | **404**: não há rota de selo acessível nesta instância. O selo 34 fica de fora do fluxo (aviso ao operador)                                                                   |
| `findOccurrences`               | `GET /api/event/findOccurrences` com filtro por evento (`event:id`, `eventId`)                                                                                | **500**; não usar — ler por `eventOccurrence/find`                                                                                                                            |

Campos da ocorrência no formulário: `eventId`, `spaceId`, `startsOn` (`AAAA-MM-DD`),
`startsAt`/`endsAt` (`HH:MM`), `duration` (minutos), `frequency` (`once`), `until` (data final),
`price`, `description`.

## Armadilha medida: resposta 404 que criou mesmo assim

Duas ocorrências cujo POST respondeu 404 HTML (sem o header `X-Requested-With`) **foram criadas**
mesmo assim — constatado listando as ocorrências do evento de teste. Regra para o fluxo: resposta
que não é JSON 200 é **estado desconhecido**; reler as ocorrências do evento antes de tentar de
novo, nunca reenviar às cegas.

## Taxonomias da instância

- `classificacaoEtaria` (select): `Livre`, `10 anos`, `12 anos`, `14 anos`, `16 anos`, `18 anos`.
  A planilha tem `livre` (normalizar) e `19 anos` (2 linhas → recusar).
- `linguagem` (`GET /api/term/list/linguagem`, 45–47 valores): inclui `Música`,
  `Gastronomia e Cultura Alimentar`, `Outros`, `Teatro`, `Dança`, `Humor`, `Esporte`,
  `Artes Visuais`… **Não incluem** `Festival`, `Saúde`, `Economia Criativa` nem `Cultura Popular e
  Tradicional` (valores que a planilha tem). Por decisão do Lucas (23/12/2026), `Festival`,
  `Saúde` e `Economia Criativa` vão como `Outros` (tabela `AREA_PARA_LINGUAGEM` em
  `src/mapear-linha.js`, como a aba `Espelho_Mapa` já fazia com Festival e Saúde); qualquer outra
  Área fora da taxonomia, como `Cultura Popular e Tradicional`, é recusada com erro de campo.
- Formato de `rule` gravado pelos eventos do Farol já publicados (paridade):
  `{spaceId, startsOn, startsAt, endsAt, duration, frequency, until, price, description}` com
  `duration` 90 na maioria, `price` entre `pago`/`Gratuito`, e `description` no formato
  "Dia 12 de Dezembro de 2026 às 22:00".

## Limpeza (estado da instância)

Ocorrências de teste 20945, 20946 e 20947 apagadas; evento de teste 23337 na lixeira
(`status: -10`), fora do `find` público. Nenhum conteúdo público foi criado.
