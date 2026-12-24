# LEIAME — test/fixtures/ce

Respostas da API **pública** do Mapa Cultural do Ceará
(`https://mapacultural.secult.ce.gov.br`), coletadas em 23/12/2026, sem chave
nem token, com User-Agent de navegador (a instância recusa conexão sem UA:

`Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`).

| Arquivo | Rota | Observação |
| --- | --- | --- |
| `event-describe.json` | `GET /api/event/describe` | 200; campos e metadados da entidade evento. |
| `eventoccurrence-describe.json` | `GET /api/eventOccurrence/describe` | 200; a rota existe. |
| `linguagens.json` | `GET /api/term/list/linguagem` | 200; 45 termos (a taxonomia de `linguagem` que o mapeamento precisa respeitar). |
| `evento-exemplo.json` | `GET /api/event/find` + `GET /api/event/findOccurrences` | 3 eventos públicos (ids 21900, 22791, 22831) com `@select=id,name,subTitle,shortDescription,classificacaoEtaria,terms`, e as ocorrências de cada um (1 por evento) vindas de `findOccurrences` com `@from=2026-12-01&@to=2027-03-01`. |

## Rotas que NÃO responderam como esperado

- `GET /api/event/findOccurrences` com filtro por evento (`event=EQ(220)` ou
  `event=IN(220,2,4)`) responde **HTTP 500** ("A website error has occurred").
  Não é falha de autenticação: a rota sem filtro responde 200. Para buscar as
  ocorrências de um evento específico, use a janela `@from`/`@to` e filtre o
  `event_id` no cliente (foi o que o `evento-exemplo.json` fez), ou
  `GET /api/eventOccurrence/find?event=EQ(...)` (responde 200, mas devolve
  `[]` para eventos sem ocorrência ativa e traz `rule` sem `startsOn` na raiz).
- `GET /api/eventOccurrence/find` devolve a regra dentro de `rule` e as datas
  como `starts_on`/`starts_at` — nomes diferentes do `findOccurrences`, que usa
  `rule.startsOn` e `starts_at` no nível da ocorrência. Quem consumir esses
  fixtures deve escolher uma das duas formas.
