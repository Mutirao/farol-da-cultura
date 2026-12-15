# ADR-0013: Contrato de leitura da agenda em JSON-LD (schema.org)

- **Status:** Proposto. Implementado na tarefa U9.1 do [plano unificado](../PLANO-UNIFICADO-2026-11-16.md) (migração `20261215000100_contrato_jsonld.sql`), sem uso em produção ainda. Vira Aceito quando o primeiro consumidor externo ao app Expo (o app Flutter legado) o usar de ponta a ponta e as decisões humanas abaixo forem registradas.
- **Data:** 2026-12-15
- **Decisores:** _______________________
- **Requisitos:** troca da fonte de dados do app Flutter legado; estabilidade da leitura pública entre binários de loja e migrações
- **Referências:** [contrato v1](../contrato-schema-org-v1.md), [ADR-0009](0009-ecossistema-institucional.md), [ADR-0010](0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md), [ADR-0012](0012-comunicacao-escuta-publica-lgpd.md), [ontologia e fluxo](../ONTOLOGIA-E-FLUXO.md), skill `farol-rls`.

## Contexto

Hoje cada cliente lê as tabelas por PostgREST com um `select` embutido. O app Expo faz
isso em `apps/app/src/agenda/dados.ts`, e o contrato implícito é o esquema: se uma coluna
falta, o PostgREST recusa o `select` inteiro. O remendo `SELECAO_SEM_PROCEDENCIA` existe
por isso, e um binário já publicado quebra a cada migração que renomeia ou remove coluna.

Dois fatos novos pedem um contrato próprio, em vez de mais remendos:

1. O app Flutter legado (`FarolCultural/farol-cultural`) precisa trocar a API antiga —
   fora do ar (HTTP 502 em 14 e 15/12/2026) e cujo servidor não está em nenhum repositório
   nosso — pelo Supabase. Ele consome JSON no formato dessa API.
2. Foi pedido padronizar os dados de eventos, espaços e categorias num vocabulário
   público, em vez de inventar um quarto formato.

O ADR-0009 já fixou que o Supabase não mantém catálogo concorrente: o que se publica é
projeção de registros confirmados. Este ADR só define a forma dessa projeção.

## Decisão

**D1. schema.org é o contrato de leitura, nunca o modelo interno.** As tabelas continuam
sendo a fonte de verdade; as funções só projetam e não persistem nada. Nenhuma coluna
ganha o nome de uma propriedade schema.org.

**D2. Três RPCs `security invoker` em `public`:** `agenda_eventos_jsonld`,
`agenda_espacos_jsonld` e `agenda_categorias_jsonld`. A RLS de `eventos`, `espacos`,
`eventos_datas` e `eventos_categorias` decide o que é público; as funções não repetem o
filtro `publicado`. `anon` e `authenticated` executam; PUBLIC não. Os normalizadores
ficam no schema `jsonld`, que o PostgREST não expõe, porque o `anon` não enxerga
`private` e não queremos um endpoint por normalizador.

**D3. Versão no payload e evolução aditiva.** Todo feed traz `farol:contrato: "v1"`.
Dentro de v1 só entram propriedades novas e opcionais. Uma quebra vira funções novas com
sufixo `_v2`; a v1 fica enquanto houver binário de loja que a use.

**D4. Núcleo do v1:** `Event` (subtipo pela categoria, uma ocorrência por data em
`subEvent`), `Place` com `PostalAddress`, `GeoCoordinates` e `amenityFeature`, `Offer`,
`PeopleAudience` e `DefinedTerm`/`DefinedTermSet`. Só colunas que já existem.

**D5. O que fica de fora do v1, e por quê:**

- `Organization` e `organizer`: a ontologia (§2) deixa organizações fora do núcleo, e
  procedência não é autoria. Procedência vai como literal `farol:procedencia`.
- Telefone: dado pessoal em potencial; sairia de "um a um na página do Mapa" para "em lote
  por RPC pública".
- `eventStatus`: o ADR-0012 D1/D4 manda a agenda não ser editada; cancelamento é um aviso
  com expiração, e `EventCancelled` voltaria a "agendado" quando o aviso expirasse. A
  ausência vale `EventScheduled` para os consumidores do schema.org.
- Subtipo de `Place`, hierarquia de espaços, `libras`/`audiodescricao`, `site`, `cep`,
  `uf` e categorias curadas: exigem colunas novas e mexem em `importar_agenda`, a função
  mais sensível do banco (já definida ou redefinida em sete migrações). Ficam para uma etapa própria,
  sob gate, uma migração por vez.

**D6. Propriedade sem equivalente no vocabulário leva prefixo `farol:`**
(`fonte`, `procedencia`, `procedenciaNome`, `destaque`). O vocabulário v30.1 não tem
`publisher`, `dateModified` nem `additionalProperty` em `Event`, nem `openingHours` em
`Place`.

**D7. Ausência é omissão.** Nada de `0,0`, `false` presumido ou texto vazio: propriedade
sem dado some. Preço só vira número quando o texto inteiro é um valor em reais
(`"R$ 40,00 (material incluído)"` fica só na descrição); classificação só vira idade na
escala 0/10/12/14/16/18.

**D8. Fuso vem da instância.** `startDate`/`endDate` levam o deslocamento de
`instancias_oficiais.fuso`. Fonte sem instância registrada, ou com fuso inválido, sai em
UTC (`Z`): é correto e não presume fuso (ontologia §2: horário sem fuso não recebe
`America/Fortaleza` por conveniência).

**D9. Identidade:** `identifier.propertyID` usa `instancias_oficiais.base`, não `fonte`
(ontologia §4: base + tipo + id). Duas instâncias da mesma base emitem a mesma identidade
para o mesmo registro.

**D10. Teste de contrato com vocabulário pinado.** O teste pgTAP
`supabase/tests/020_contrato_jsonld.test.sql` falha se uma saída tiver tipo, propriedade ou
`farol:` fora de um subconjunto fixado do schema.org v30.1 (2026-09-16).
`scripts/contrato/verificar-vocabulario.ts` confere esse subconjunto contra o vocabulário
oficial; o pgTAP, que roda no `supabase-smoke`, não precisa de rede.

## Consequências

- O app Flutter pode trocar de fonte sem conhecer o esquema, e o contrato sobrevive a
  migrações. A mesma camada serve depois a JSON-LD na web (ainda hipótese, não medida).
- Há dois caminhos de leitura até uma decisão: o Expo continua lendo as tabelas
  (`dados.ts` não muda) e o Flutter lê o contrato.
- Cada chamada calcula o JSON no banco. A página é limitada (padrão 100, no máximo 500) e
  paginada por keyset porque o `statement_timeout` do `anon` no Supabase hospedado é curto;
  o custo real só se mede com dado de produção.
- O prefixo `farol:` aponta para `https://farol.app.br/ns#`, que ainda não responde nada.
  Um IRI de vocabulário não precisa ser dereferenciável, mas publicar a página é um custo
  pequeno e pendente.
- `@base` fixa `https://farol.app.br/` na migração; trocar o domínio exige migração.

## Alternativas consideradas

- **JSON próprio, sem vocabulário.** É o que o `select` embutido já é; não resolve a
  quebra por migração e cria um quarto formato.
- **Views por tabela expostas pelo PostgREST.** Versionam a forma, mas continuam
  acopladas a colunas e repetem o problema do `select` recusado.
- **Camada em TypeScript (Edge Function) gerando o JSON-LD.** Uma implementação em SQL
  basta; um gêmeo em TS exigiria paridade dupla, como a do CSV do Mapas.
- **Criar já as colunas do plano completo (A2).** Mexe na função de importação sem
  consumidor pedindo; o v1 prova o contrato primeiro.

## Decisões humanas pendentes

1. O Flutter é cliente definitivo ou ponte até o Expo assumir a listagem? Muda o ganho de
   investir em A2.
2. Política do telefone de produção (entra em `organizer`? em que condição?).
3. Se e como `eventStatus` entra, dado o ADR-0012.
4. Licença de reuso dos dados do Mapa antes de divulgar o feed a terceiros. Hoje ele é
   público como as tabelas já são, mas não é anunciado como feed aberto.
5. Quem publica a página `https://farol.app.br/ns` e se o domínio é definitivo.
