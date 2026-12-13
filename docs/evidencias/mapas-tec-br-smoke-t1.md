# Evidência — smoke T1 no mapas.tec.br (2026-12-13)

Escrita real com a chave de aplicativo do operador (JWT ES256 `{pk, tm}` assinado com a
`privateKey` do UserApp), conforme [ADR-0010 D2](../adr/0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md)
e o [plano de 12/12](../plans/2026-12-12-plano-mapas-tec-br-fila-e-destaque.md). A chave não
circulou em chat nem commit.

## O que funcionou (medido, sem base64 de conteúdo no log)

| Passo                                                        | Resultado                                                                                                         |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `GET /api/event/find` com `Authorization: Bearer`            | 200 (o middleware JWT global do módulo Apps aceita)                                                               |
| `POST /event/index` com `status: 0`                          | cria **rascunho** (JSON com o `id`)                                                                               |
| Rascunho no `find` público                                   | **não aparece** (filtro `status > 0`)                                                                             |
| `POST /eventOccurrence/index` (form-urlencoded)              | cria ocorrência (exige `eventId`, `spaceId`, `description`, `price` e os campos da `rule` no nível raiz do corpo) |
| `findOccurrences` com rascunho + ocorrência                  | **não aparece** ✓                                                                                                 |
| `PATCH /event/single/{id}` com `status: 1`                   | publica                                                                                                           |
| `find`/`findOccurrences` após publicar                       | aparece ✓                                                                                                         |
| `DELETE /eventOccurrence/single/{id}` e `/event/single/{id}` | lixeira ✓                                                                                                         |
| Selo "Farol Destaque" no evento publicado                    | `seals` chega em `findOccurrences` ✓                                                                              |

## Contrato descoberto para a fila (T4)

- **JSON não é parseado** no POST de ocorrência (o ingestor do fork postava JSON: não funcionaria).
  Corpo em **`application/x-www-form-urlencoded`, campos no nível raiz**: `eventId`, `spaceId`,
  `description` (texto legível do horário, obrigatório), `price` (obrigatório, mesmo vazio → usar
  "Gratuito"), `frequency`, `startsOn`, `startsAt`, `endsAt`, `duration`.
- `POST /event/index` aceita JSON com `terms: { linguagem: [...] }` obrigatório nesta instância.
- Rascunho (`status: 0`) nunca vaza para a agenda pública — a fila pode criar o candidato e o
  curador só publica.
- A projeção de recorrência tem defasagem de minutos (`jobsInterval: 5`): publicado hoje às 00:00
  apareceu no `findOccurrences` minutos depois (conferido com o "Festival de novidades 2027").

## Estado

- Eventos de teste apagados (lixeira da instância); a instância ficou só com o conteúdo do parceiro.
- **T1: concluído.** Pendente na fonte: verificação do `mapas-tec-br` não é mais bloqueio (API viva);
  T4 (fila no `workers/sympla`) e T6 (ativação) seguem o plano.
