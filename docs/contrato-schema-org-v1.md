# Contrato de leitura da agenda — schema.org v1 (JSON-LD)

> **Estado:** Vigente a partir de 15/12/2026 como especificação do que a migração `20261215000100_contrato_jsonld.sql` implementa. O [ADR-0013](adr/0013-contrato-de-leitura-schema-org.md) que o justifica ainda é Proposto.
> **Escopo:** leitura pública de eventos, espaços e categorias, só com colunas que já existem. Não cobre escrita, JSON-LD na web nem as colunas novas listadas em §7.
> **Consumidor atual:** o app Flutter legado (`FarolCultural/farol-cultural`). O app Expo continua lendo as tabelas.

## 1. Como consumir

Três RPCs do PostgREST, executáveis por `anon` e `authenticated`. A chave publicável vai só no
cabeçalho `apikey` (o mesmo que `scripts/web/verificar-supabase.ts` usa).

| RPC                                       | Parâmetros                                                | Devolve                                  |
| ----------------------------------------- | --------------------------------------------------------- | ---------------------------------------- |
| `agenda_eventos_jsonld(p_apos, p_limite)` | `p_apos` bigint (padrão 0), `p_limite` 1–500 (padrão 100) | `Event` com as ocorrências em `subEvent` |
| `agenda_espacos_jsonld(p_apos, p_limite)` | idem                                                      | `Place`                                  |
| `agenda_categorias_jsonld()`              | —                                                         | `DefinedTermSet` e `DefinedTerm`         |

```sh
curl -sS "$SUPABASE_URL/rest/v1/rpc/agenda_eventos_jsonld" \
  -H "apikey: $CHAVE_PUBLICAVEL" -H 'Content-Type: application/json' \
  -d '{"p_apos": 0, "p_limite": 100}'
```

**Paginação por keyset.** Enquanto a resposta trouxer `farol:proximo`, chame de novo com
`p_apos` igual a ele. A última página não traz a propriedade. A ordem é por `id` crescente e
estável; um registro novo com id maior aparece numa chamada posterior. Limite abaixo de 1 vale 1
e acima de 500 vale 500.

Toda resposta é `{"@context": …, "farol:contrato": "v1", "@graph": […]}`.

## 2. Regras

- **IRIs relativos.** `@base` é `https://farol.app.br/`; `evento/12` é a página do evento no app
  web. Ids: `evento/{id}`, `evento/{id}#data-{id}` (ocorrência), `espaco/{id}`, `categoria/{id}`,
  `categorias` (o conjunto).
- **Listas são sempre arrays** (`subEvent`, `about`, `amenityFeature`), declarado no contexto
  com `@container: @set`.
- **Datas** em ISO 8601 com o deslocamento do fuso da instância da fonte
  (`instancias_oficiais.fuso`): `2030-06-10T19:00:00-03:00`. Fonte sem instância ativa, ou com
  fuso inválido, sai em UTC (`…Z`): correto, mas sem hora local. O consumidor não deve presumir
  fuso.
- **Ausência é omissão.** Sem dado, a propriedade some: nunca `0,0`, `false` presumido ou `""`.
- **Fora do vocabulário, prefixo `farol:`**: `fonte`, `procedencia`, `procedenciaNome`,
  `destaque` nos nós, e `contrato`/`proximo` no topo.
- **RLS decide o que é público.** Evento, espaço e data não publicados não aparecem; uma
  ocorrência cujo espaço não é público fica sem `location`.
- **Identidade.** `identifier.propertyID` é a `base` da instância (cai para a própria `fonte`
  quando não há instância ativa) e `value` é o `id_externo`.

## 3. Mapeamento

| Conceito          | schema.org                                                                                                           | Origem                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Evento            | `Event` ou subtipo (§4), `name`, `image`, `identifier`                                                               | `eventos.nome`, `imagem_url`, `id_externo`             |
| Descrição         | `description` (a longa, senão a curta); `disambiguatingDescription` (a curta, só se há longa)                        | `descricao_longa`, `descricao_curta`                   |
| Classificação     | `audience` → `PeopleAudience.suggestedMinAge`                                                                        | `classificacao_etaria` (§4)                            |
| Categoria         | `about` → `{"@id": "categoria/{id}"}`                                                                                | `eventos_categorias`                                   |
| Ocorrência        | `subEvent[]`: `Event` com `startDate`, `endDate`, `location`                                                         | `eventos_datas.inicio`, `fim`, `espaco_id`             |
| Preço             | `isAccessibleForFree` (se `gratuito` é conhecido); `offers` (`Offer`: `price`, `priceCurrency` `BRL`, `description`) | `eventos_datas.gratuito`, `preco`                      |
| Fonte             | `farol:fonte`, `farol:procedencia`, `farol:procedenciaNome`, `farol:destaque`                                        | `fonte`, `procedencia`, `procedencia_nome`, `destaque` |
| Espaço            | `Place`: `name`, `description`, `identifier`                                                                         | `espacos.nome`, `descricao`, `id_externo`              |
| Endereço          | `address` → `PostalAddress` (`streetAddress`, `addressLocality`, `addressCountry` `BR`)                              | `endereco`, `municipio`                                |
| Coordenada        | `geo` → `GeoCoordinates`                                                                                             | `latitude`, `longitude` (ambas ou nenhuma)             |
| Acessibilidade    | `amenityFeature[]` → `LocationFeatureSpecification` (`name` verbatim, `value` `true`)                                | `acessibilidade_fisica` (itens em branco somem)        |
| Categoria (termo) | `DefinedTerm` (`name`, `inDefinedTermSet`) no `DefinedTermSet` `categorias`                                          | `categorias.nome`                                      |

`addressCountry: "BR"` só aparece quando há endereço ou município; o catálogo atual é brasileiro.

## 4. Normalizadores

Conservadores de propósito: na dúvida, omitem. Cobertos por tabela no pgTAP.

| Entrada (`jsonld.*`)                                                                   | Saída                                        |
| -------------------------------------------------------------------------------------- | -------------------------------------------- |
| `preco('R$ 10,00')`, `('R$10')`, `('R$ 1.234,50')`                                     | `10.00`, `10`, `1234.50`                     |
| `preco('R$ 40,00 (material incluído)')`, `('R$ 10 a R$ 20')`, `('10')`, `('Gratuito')` | `null` (o texto vai em `offers.description`) |
| `idade_minima('Livre')`, `('L')`, `('livre para todos os públicos')`                   | `0`                                          |
| `idade_minima('18 anos')`, `('+16')`, `('14+')`, `('a partir de 12 anos')`             | `18`, `16`, `14`, `12` (só 10/12/14/16/18)   |
| `idade_minima('15 anos')`, `('Livre (menores de 10 acompanhados)')`                    | `null`                                       |
| `tipo_evento('Música')` … `('Teatro')`, `('Dança')`                                    | `MusicEvent`, `TheaterEvent`, `DanceEvent`   |
| `tipo_evento('Cinema')`, `('Audiovisual')`                                             | `ScreeningEvent`                             |
| `tipo_evento('Exposição')`, `('Artes Visuais')`                                        | `ExhibitionEvent`                            |
| `tipo_evento('Formação')`, `('Curso ou Oficina')`, `('Ação Educativa')`                | `EducationEvent`                             |
| `tipo_evento('Esporte')`, `('Literatura')`                                             | `SportsEvent`, `LiteraryEvent`               |
| `instante('2030-06-10T22:00:00Z', 'America/Fortaleza')`                                | `2030-06-10T19:00:00-03:00`                  |

O subtipo do evento vem das categorias: se todas as categorias mapeáveis dão o mesmo subtipo,
ele vale; categorias que divergem, ou sem equivalente, deixam o evento em `Event`.

## 5. Exemplos

Resposta real do banco local (evento de teste do mapas.tec.br), com o `@context` e os campos
reordenados para leitura:

```json
{
  "@context": {
    "@vocab": "https://schema.org/",
    "@base": "https://farol.app.br/",
    "farol": "https://farol.app.br/ns#",
    "subEvent": { "@container": "@set" },
    "about": { "@container": "@set" },
    "amenityFeature": { "@container": "@set" }
  },
  "farol:contrato": "v1",
  "@graph": [
    {
      "@id": "evento/393",
      "@type": "ExhibitionEvent",
      "name": "Festival de novidades 2027",
      "description": "teste",
      "identifier": {
        "@type": "PropertyValue",
        "propertyID": "mapas-tec-br",
        "value": "3"
      },
      "about": [{ "@id": "categoria/6" }],
      "audience": { "@type": "PeopleAudience", "suggestedMinAge": 18 },
      "subEvent": [
        {
          "@id": "evento/393#data-449",
          "@type": "Event",
          "startDate": "2026-12-25T00:00:00-03:00",
          "location": { "@id": "espaco/106" },
          "isAccessibleForFree": true,
          "offers": { "@type": "Offer", "description": "Gratuito" }
        }
      ],
      "farol:fonte": "mapas-tec-br",
      "farol:procedencia": "mapas-tec-br",
      "farol:procedenciaNome": "Mapas Tec BR",
      "farol:destaque": true
    }
  ]
}
```

Uma ocorrência paga com valor puro leva `"offers": {"@type": "Offer", "price": 10.00, "priceCurrency": "BRL", "description": "R$ 10,00"}`.

```json
{
  "@id": "espaco/1",
  "@type": "Place",
  "name": "Teatro das Marés (fictício)",
  "description": "Sala de espetáculos de exemplo, com 200 lugares.",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "Rua das Jangadas, 100 - Centro",
    "addressLocality": "Fortaleza",
    "addressCountry": "BR"
  },
  "geo": {
    "@type": "GeoCoordinates",
    "latitude": -3.7275,
    "longitude": -38.527
  },
  "amenityFeature": [
    {
      "@type": "LocationFeatureSpecification",
      "name": "Rampa de acesso",
      "value": true
    }
  ],
  "identifier": {
    "@type": "PropertyValue",
    "propertyID": "seed",
    "value": "espaco-1"
  },
  "farol:fonte": "seed"
}
```

Categorias: `{"@id": "categorias", "@type": "DefinedTermSet", "name": "Categorias da agenda"}`
seguido de `{"@id": "categoria/1", "@type": "DefinedTerm", "name": "Música", "inDefinedTermSet": {"@id": "categorias"}}` e as demais.

## 6. Verificação

- **pgTAP** (`supabase/tests/020_contrato_jsonld.test.sql`, no `supabase-smoke`): privilégios,
  `security invoker` (o evento não publicado não vaza), normalizadores, paginação, formato dos
  três feeds e o **teste de contrato**: nenhuma saída pode ter tipo, propriedade ou `farol:` fora
  do subconjunto pinado no próprio arquivo (entre `-- pin:begin` e `-- pin:end`).
- **Pin contra o vocabulário oficial:** `node scripts/contrato/verificar-vocabulario.ts`
  baixa o `schemaorg-current-https.jsonld` (ou recebe o caminho dele) e confere se cada
  propriedade vale para o tipo e se os subtipos descendem de `Event`. Teste do verificador:
  `pnpm vitest run scripts/test/verificar-vocabulario.test.ts`.
- **Última conferência:** 15/12/2026, schema.org **v30.1** (2026-09-16),
  `schemaorg-current-https.jsonld` com sha256
  `0a4b8c4c910fc831ec8695196510973390906a5ee34dc6b862dfec4d21a12f74`: 35 propriedades e 8
  subtipos válidos. Ao mudar o contrato, ou ao subir a versão do vocabulário, rode o verificador
  e atualize esta linha.

```sh
pnpm supabase test db
node scripts/contrato/verificar-vocabulario.ts
```

## 7. Fora do v1

Decisões e motivos no [ADR-0013](adr/0013-contrato-de-leitura-schema-org.md) (D5):
`Organization`/`organizer`, telefone, `eventStatus`, subtipo de `Place`, hierarquia de espaços
(`containedInPlace`), `libras`/`audiodescricao`, `site`, `cep`, `uf`, `sameAs` para a página no
Mapa (nenhuma coluna guarda essa URL) e categorias curadas.

Lacunas do próprio vocabulário (v30.1), que o contrato resolve com `farol:` ou deixa de fora:
`Event` não tem `publisher`, `dateModified`, `additionalProperty` nem `accessibilityFeature`;
`Place` só tem `openingHours` dentro de `CivicStructure`.

## 8. Evolução

Dentro de v1 só entram propriedades e parâmetros novos e opcionais; o consumidor ignora o que
não conhece e confere `farol:contrato`. Uma quebra cria `agenda_*_jsonld_v2` ao lado das atuais.

- **v1** (15/12/2026, `20261215000100_contrato_jsonld.sql`): o que está em §1–§7.
- **v1.1** (24/12/2026, `20261224000100_organizacoes_recorte.sql`): parâmetro opcional `p_org`
  nas três RPCs (§9). Sem ele a resposta é a do v1, byte a byte, e continua declarando
  `farol:contrato: "v1"`. Só a resposta com `p_org` declara `"v1.1"`.

Parâmetro novo troca a assinatura da função (drop + create), nunca acrescenta uma sobrecarga: o
PostgREST recusa a chamada quando duas versões casam com os mesmos argumentos.

## 9. v1.1 — recorte por organização

Uma organização do kit soberano ([ADR-0015](adr/0015-farol-no-kit-soberano.md)) lê só a parte
da agenda que é dela. O recorte fica em `public.organizacoes`. Leitura é pública. Escrita só por
migração ou `service_role`. As organizações reais (`farol`, `rede`…) entram por outra migração
(T6).

**`farol` é a agenda inteira.** O app trata `EXPO_PUBLIC_ORG` ausente, vazia ou `farol` como a
agenda inteira e não lê a tabela. Para `p_org=farol` dar o mesmo resultado, a migração
`20261228000100_organizacao_farol.sql` (produção autorizada em 28/12/2026) cadastra
`farol` com todas as instâncias oficiais do catálogo (hoje `mapa-cultural-ce`, `rede-das-artes` e
`mapas-tec-br`) em `instancias`, sem município e sem procedência. Até ela ser aplicada,
`p_org=farol` responde `22023`. Instância oficial nova entra também nessa linha, por migração
própria; senão o app mostra os eventos dela e o contrato não. O pgTAP 023 falha quando as duas
listas se separam. Nos eventos, `p_org=farol` é igual à agenda inteira; nos espaços, não: com
`p_org`, um espaço só aparece se tiver ocorrência de evento do recorte, então espaço sem evento
fica de fora, em qualquer organização.

**`rede` é o que a Rede publica no subsite dela.** A migração `20261229000100_organizacao_rede.sql`
cadastra `rede` com `instancias = {mapas-tec-br}` e `procedencias = {rede-soberania-digital}`. A
coleta dá essa procedência a todo evento do subsite 2 do mapas.tec.br, qualquer que seja o agente
dono (`workers/coleta/src/procedencia.ts`).

| Coluna         | Tipo     | Casa com                                                  |
| -------------- | -------- | --------------------------------------------------------- |
| `id`           | `text`   | slug pedido em `p_org` (`^[a-z0-9][a-z0-9-]{1,62}$`)      |
| `nome`         | `text`   | —                                                         |
| `instancias`   | `text[]` | `eventos.fonte` (normalmente `instancias_oficiais.slug`)  |
| `municipios`   | `text[]` | `espacos.municipio`, sem caixa e sem espaço nas pontas    |
| `procedencias` | `text[]` | `eventos.procedencia` (dono ou subsite no Mapa, ADR-0010) |

| RPC                                              | Novo parâmetro               |
| ------------------------------------------------ | ---------------------------- |
| `agenda_eventos_jsonld(p_apos, p_limite, p_org)` | `p_org` text (padrão `null`) |
| `agenda_espacos_jsonld(p_apos, p_limite, p_org)` | idem                         |
| `agenda_categorias_jsonld(p_org)`                | idem                         |

```sh
curl -sS "$SUPABASE_URL/rest/v1/rpc/agenda_eventos_jsonld" \
  -H "apikey: $CHAVE_PUBLICAVEL" -H 'Content-Type: application/json' \
  -d '{"p_org": "farol", "p_apos": 0, "p_limite": 100}'
```

**Regras do recorte.**

- **Dimensões se combinam por E.** Dimensão vazia não restringe. Recorte sem nenhuma dimensão
  preenchida é vazio: `@graph` vem `[]` nos três feeds, nunca a agenda inteira.
- **Evento** entra quando casa com todas as dimensões preenchidas. O município vale por
  ocorrência: o evento entra se ao menos uma ocorrência é num espaço público de um município do
  recorte, e o `subEvent` traz só essas ocorrências. Sem município no recorte, vêm todas as
  ocorrências, também as sem espaço.
- **Espaço** entra quando tem ao menos uma ocorrência do recorte. São exatamente os espaços que o
  feed de eventos da mesma organização cita em `location`. Espaço sem ocorrência do recorte não
  aparece, mesmo que seja da instância ou do município.
- **Categoria** entra quando algum evento publicado do recorte a usa. O `DefinedTermSet`
  `categorias` vem junto, e some quando não há nenhuma categoria.
- **Organização inexistente** é erro `22023` (`organização inexistente: <id>`; HTTP 400 no
  PostgREST), mesmo numa página vazia. Nunca vira a agenda inteira.
- **Identidade não muda.** Um evento que cai em dois recortes tem o mesmo `@id` e o mesmo nó
  nos dois.
- **Paginação** por keyset igual à do v1: `farol:proximo` é o último id da página do recorte.
- **RLS continua decidindo.** Evento, espaço e data não publicados não entram em recorte nenhum.

Com `p_org`, o topo da resposta traz `"farol:contrato": "v1.1"` e `"farol:org": "<id>"`. Os nós
do `@graph` têm a mesma forma do v1; só o `subEvent` pode vir filtrado por município. O pin do
vocabulário (§6) vale igual.

Verificação: `supabase/tests/021_organizacoes_recorte.test.sql` compara a saída sem `p_org` com
uma cópia literal das funções v1 (md5 do jsonb) e cobre os recortes por instância, procedência
e município, o recorte vazio, a organização inexistente, a paginação e os privilégios de
`public.organizacoes`.
