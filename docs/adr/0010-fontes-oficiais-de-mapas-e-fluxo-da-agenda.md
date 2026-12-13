# ADR-0010: Fontes oficiais de Mapas e fluxo da agenda

- **Status:** Aceito quanto à direção e às decisões D1–D7; implementação sujeita ao [plano de 2026-12-12](../plans/2026-12-12-plano-fontes-oficiais-e-procedencia.md) e aos gates humanos dele. Complementa o [ADR-0009](0009-ecossistema-institucional.md): fecha o que ele deixou em aberto (destino da preparação de envio e relação com a Funarte).
- **Data:** 2026-12-12
- **Decisor:** usuário, em sessão: definiu as três fontes oficiais e o destino dos scrapers, e respondeu às seis perguntas do plano (fila como rascunho nativo; ingerir tudo e filtrar por município no app; `duration 0` sem fim; rótulos; filtro por procedência nesta entrega).
- **Referências:** [ontologia e fluxo](../ONTOLOGIA-E-FLUXO.md), [ADR-0007](0007-importacao-da-agenda.md), [plano unificado](../PLANO-UNIFICADO-2026-11-16.md), [plano dos crawlers](../plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md).

## Contexto

O ADR-0009 fixou que um registro coletado só entra na agenda depois de confirmado na API de uma instância de Mapas, mas não escolheu qual instância recebe a preparação de envio e tratou a Funarte como exemplo não comprovado. Na prática:

- a agenda lê uma única fonte (`mapa-cultural-ce`); `eventos.fonte` guarda só o slug da instância;
- os scrapers (Sympla) gravam numa coleta própria (`public.events`), que tem curadoria e CSV de 29 colunas no painel e depende de incorporação manual no Mapa;
- nada no Farol distingue o que a Secult de Fortaleza, o Cultura.CE, o próprio Farol ou a Funarte registraram. O Mapa do Ceará entrega o dono (`owner`) e o subsite de cada evento na mesma chamada que já fazemos, e o worker descarta os dois.

**Medido em 2026-12-12** (GET anônimo, sem escrita; reprodução no [apêndice](#apêndice-evidências-de-2026-12-12)):

| Fonte                            | Instância e API                                                                                                                                                                                                                                    | Observado                                                                                                                                                                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mapa Cultural do Ceará           | `mapacultural.secult.ce.gov.br`, base própria. A API do domínio **sem escopo** inclui os subsites municipais.                                                                                                                                      | Janela de 62 dias: 186 ocorrências, 169 eventos. Quem publica: agente 162648 "Agenda Rece (Cultura CE)" (89), agente 171686 "Farol da Cultura" (73), um subsite municipal (Aquiraz, 1), agentes individuais (6). O agente 24944 (SecultFor) tem 487 eventos, 0 na janela. |
| Rede das Artes (Funarte)         | `rededasartes.cultura.gov.br` é o **subsite 102** da base federal do MinC. A API do domínio é **escopada** ao subsite: `mapa.cultura.gov.br` lista só o subsite 4 e `subsite=EQ(102)` devolve 0 lá. Os dois domínios listam os mesmos 42 subsites. | 192 ocorrências de 6 eventos, todas em SC. `rule.duration = 0` em 192/192. `space.acessibilidade_fisica` vem como lista (no Ceará é texto com `;`). O parser atual rejeita 192/192 linhas.                                                                                |
| mapas.tec.br (fork da RedeMapas) | Fork do Mapas v7.7 operado em k3s. O runbook de 2026-12-09 (repositório `RedeMapas/mapas`, `docs/plans/2026-12-09-mapas-tec-br-garantir-funcionamento.md`) registra 1 evento, **zero backup**, e-mail nunca enviado e 1 réplica.                   | `503 no available server` (Cloudflare) em `/`, `/api/event/find` e `/health.php`; sem resposta em nova tentativa. O contrato da API **não foi verificado**.                                                                                                               |

O ingestor do fork (fila, revisão e importação pela API do Mapas) é posterior à imagem em produção, usa SQLite e cookie de admin, e não tem endpoint para receber candidatos de fora: só o conector Sympla interno dele enche a fila.

## Decisão

**D1. Fontes oficiais.** A agenda pública é sempre a projeção da API pública de uma instância de Mapas registrada em `public.instancias_oficiais`. As três fontes oficiais são `mapa-cultural-ce`, `rede-das-artes` (Funarte) e `mapas-tec-br`. Nada entra na agenda por outro caminho: nem CSV, painel, edição local ou scraper.

```text
Scrapers (Sympla, Outgo, Ingresse, Bilheteria Digital…)
  └─ enfileiram ─► mapas.tec.br: rascunho → curadoria → publicação ─┐
Mapa Cultural do Ceará (SecultFor, Cultura.CE, subsites…) ──────────┤
Rede das Artes · Funarte (subsite 102 da base federal do MinC) ─────┤
                                                                    ▼
              sincronização por instância (workers/coleta, RPC importar_agenda)
                                                                    ▼
                  public.eventos (fonte = instância) ─► app Android/iOS/web
```

**D2. Scrapers enfileiram no mapas.tec.br.** Um scraper não escreve na agenda nem em `public.eventos`. Cria cada candidato como **rascunho nativo** do Mapas (`status 0`) no mapas.tec.br, com a chave de aplicativo (JWT) própria daquele scraper. A curadoria e a publicação (`status 1`) acontecem no Mapas; o Farol lê a API depois, como lê qualquer fonte. Rascunho não aparece na API pública (`status > 0`), logo não aparece no Farol. O ingestor do fork não é o destino (decisão A do plano).

**D3. Procedência em três níveis.**

1. **Instância:** `eventos.fonte` (já existe). Distingue Ceará, Funarte e mapas.tec.br.
2. **Procedência:** quem registrou o evento no próprio Mapa (agente dono ou subsite), em `eventos.procedencia` e `eventos.procedencia_nome`. O rótulo é uma regra por instância, versionada no código do worker. No Ceará: Secult Fortaleza (agente 24944 ou subsite 77), Cultura.CE (162648), Agenda Farol (171686) e, em qualquer outro subsite, o nome dele. Na Rede das Artes, toda a instância é "Funarte · Rede das Artes". **Agente individual não tem rótulo e o nome dele não é gravado.**
3. **Fonte externa:** a plataforma de onde um candidato veio (Sympla etc.). O mapas.tec.br usa um usuário e uma chave por scraper, então o dono do rascunho identifica a plataforma. Depois de publicado, entra no nível 2 por uma regra nova para essa instância. Nada disso existe antes de D2 estar de pé.

"Publicado por" diz quem registrou no Mapa, não quem realiza o evento.

**D4. Fonte nova exige contrato.** Uma instância só alimenta a agenda depois de: linha no catálogo (`ativa = false`) por migração; contrato escrito (formato da API, escopo, território, fuso); amostra sanitizada em teste; prévia no painel com `rejeitadas = 0`; ativação humana por migração. O contrato muda por instância. Diferenças já observadas:

| Ponto                   | Mapa Cultural do Ceará        | Rede das Artes                                             |
| ----------------------- | ----------------------------- | ---------------------------------------------------------- |
| `acessibilidade_fisica` | texto com `;`                 | lista de textos                                            |
| `rule.duration`         | minutos; 0 em 4 de 186 linhas | 0 em 192 de 192; horas só em `rule.description`            |
| Recorrência             | `once` e `weekly`             | `daily` longa (jul/2026–mai/2027): até 63 datas por evento |
| Território              | estado (CE)                   | nacional (hoje SC)                                         |
| Escopo da API           | base inteira, inclui subsites | só o subsite 102                                           |
| Quem publica            | agentes do Ceará              | agentes de todo o país                                     |

**D5. Identidade e escopo.** A identidade institucional continua sendo base + tipo de entidade + ID (ADR-0009). A Rede das Artes pertence à base federal `mapas-minc`; o escopo (`subsite_id`) é declarado no catálogo e o worker recusa linha de outro subsite. Pode haver no máximo uma instância integral ativa por (base, escopo), e uma instância sem escopo e uma de subsite da mesma base não ficam ativas juntas (revisão humana; a deduplicação automática continua sendo U3.5). `(fonte, id_externo)` e os favoritos `fonte:id_externo` não mudam.

**D6. Território e tempo.** Ingerir tudo e filtrar no app por município (e por procedência). O fuso do horário vem da UF do espaço, com o fuso padrão declarado da instância como reserva. `rule.duration = 0` significa **fim desconhecido** (`fim` nulo), para todas as fontes.

**D7. Congelado, não apagado.** A coleta própria (`public.events`), a curadoria e o CSV de 29 colunas do painel, `vinculos_institucionais`, `registrar_coleta_minima` e o destino atual de `workers/sympla` ficam como estão, sem recursos novos. A curadoria passa a acontecer no mapas.tec.br. Dados, IDs, sequences e CSVs históricos são preservados.

## Consequências

- Um único contrato de entrada para a agenda: toda fonte é uma instância lida pela API, com cobertura declarada e leitura que nunca apaga por falha.
- O Farol passa a depender da saúde do mapas.tec.br para tudo que vier de scraper. Hoje a instância está fora do ar e sem backup. A leitura de agenda das outras duas fontes não depende dela.
- Quem está em Fortaleza passa a ver eventos de outros estados quando a Funarte for ativada, a menos que filtre por município. O filtro do app precisa funcionar com muitos municípios (hoje a folha esconde o grupo acima de 8).
- Os mais de 3.000 eventos "Agenda Farol" já no Mapa do Ceará (73 na janela) serão redescobertos pelos scrapers. A ontologia veda deduplicar entre bases, então é preciso um corte (por data ou por revisão de candidatos) antes de ligar a fila.
- A procedência é uma regra de código por instância: mudar um rótulo ou incluir um agente exige novo deploy do worker e uma nova sincronização para reescrever os eventos.
- O fuso por UF usa um fuso por estado. Municípios de borda (oeste do Amazonas, por exemplo) ficam no fuso do estado.

## Alternativas consideradas

- **Ingestor do fork como fila (B):** não escolhida. Traz deduplicação, casamento de espaço e revisão, mas exige endpoint novo de enfileiramento e persistência em Postgres num cluster sem backup.
- **Scrapers gravando direto no Mapa do Ceará:** não escolhida. O Farol não é dono dessa base e não há controle de rascunho.
- **Manter `public.events` como catálogo próprio:** não escolhida. É um segundo catálogo concorrente, o que o ADR-0009 já veda.
- **Registrar `mapa.cultura.gov.br` como fonte da Funarte:** não escolhida. O domínio principal cobre o subsite 4 ("Mapas BR"), não o 102.
- **Procedência derivada só de `fonte`:** não escolhida. Não distingue SecultFor, Cultura.CE e Agenda Farol dentro do Ceará.

## Limites de autorização e aceite

Esta decisão autoriza o código e a documentação do plano de 2026-12-12. **Não autoriza:** `db push` no projeto hospedado, ativar as linhas `rede-das-artes` ou `mapas-tec-br`, escrita em qualquer instância, chave de aplicativo no mapas.tec.br, nem deploy do app, do painel ou da função. Ativar uma fonte é decisão humana por migração, depois da prévia. A fila no mapas.tec.br (D2) só começa depois de a instância ter backup, monitoração e a API verificada; até lá é contrato, não implementação.

## Pendências

1. Verificar a API do mapas.tec.br (hoje 503) e fechar o contrato da fila: chave de aplicativo por scraper, espaço obrigatório do rascunho, selo ou agente por plataforma.
2. Ativar `rede-das-artes` depois da prévia com `rejeitadas = 0`.
3. Decidir o corte da transição dos eventos "Agenda Farol" quando a fila existir.
4. Política de revalidação e de retirada de registro (ADR-0009, U1.5).
5. Confirmar com a Funarte/MinC o compartilhamento de base antes de registrar qualquer outro subsite da base federal.

## Apêndice: evidências de 2026-12-12

GETs anônimos com `User-Agent` identificado; nenhuma escrita. `UA='farol-da-cultura-plan (+https://github.com/Mutirao/farol-da-cultura)'`.

```bash
# Escopo da API: o domínio do subsite lista só o subsite; o principal da base federal não tem os eventos dele
curl -A "$UA" 'https://rededasartes.cultura.gov.br/api/event/find?@select=id,subsite&@limit=3&@order=id%20DESC'
curl -A "$UA" 'https://mapa.cultura.gov.br/api/event/find?@select=id,subsite&subsite=EQ(102)&@limit=3'   # []
# Mesma base: os dois domínios listam os mesmos subsites (42, mesmos id/nome/url)
curl -A "$UA" 'https://rededasartes.cultura.gov.br/api/subsite/find?@select=id,name,url&@limit=500&@order=id'
curl -A "$UA" 'https://mapa.cultura.gov.br/api/subsite/find?@select=id,name,url&@limit=500&@order=id'
# Procedência no Ceará: dono e subsite saem na mesma chamada da sincronização
curl -A "$UA" -G 'https://mapacultural.secult.ce.gov.br/api/event/findOccurrences' \
  --data-urlencode '@from=2026-12-12' --data-urlencode '@to=2027-02-12' \
  --data-urlencode '@select=id,name,owner,subsite.name' \
  --data-urlencode 'space:@select=id,En_Municipio,En_Estado'
# Contrato da Funarte: duration 0, acessibilidade_fisica em lista, recorrência diária
curl -A "$UA" -G 'https://rededasartes.cultura.gov.br/api/event/findOccurrences' \
  --data-urlencode '@from=2026-12-12' --data-urlencode '@to=2027-02-12' \
  --data-urlencode '@select=id,name,owner,subsite.name' \
  --data-urlencode 'space:@select=id,name,En_Municipio,En_Estado,acessibilidade_fisica'
# mapas.tec.br
curl -sI -A "$UA" https://mapas.tec.br/    # 503 no available server (Cloudflare)
```

Natureza da evidência: observação pontual de instâncias de terceiros, não contrato nem permissão de uso. A relação de base entre `rededasartes` e `mapa.cultura.gov.br` é inferida da lista de subsites idêntica e da sequência única de IDs de evento; a Funarte/MinC não a confirmou.
