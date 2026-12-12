# Medição das fontes de dados de ônibus de Fortaleza (Etapa 1)

**Estado:** Histórico — evidência datada de **12/12/2026**; não é instrução. Fundamenta o [plano de dados de transporte](../plans/2026-12-12-plano-dados-transporte-onibus-fortaleza.md). Os números envelhecem a cada publicação do feed.

**Como reproduzir**

- `python3 scripts/transporte/auditar_gtfs.py feed.zip saida.json` (só stdlib; usa a data de hoje; se o feed estiver vencido, mede a grade nos últimos dias válidos).
- Validador oficial: MobilityData `gtfs-validator` v9.0.1 (`java -jar gtfs-validator-9.0.1-cli.jar -i feed.zip -o saida -c br`, rodado em Docker `eclipse-temurin:17-jre-alpine`).
- Os arquivos baixados ficaram fora do repositório. Os KMZ são licenciados como _Non-Commercial_ e não devem ser versionados.

## 1. Resumo

1. O GTFS aberto da ETUFOR existe, tem URL estável e é estruturalmente válido (0 ERROR no validador), mas **está vencido há 162 dias**: o calendário termina em 03/07/2026. Para qualquer data de hoje em diante — inclusive o Carnaval 2027 (06–10/02/2027) — ele tem **zero serviço**.
2. Mesmo antes de vencer, **não tinha nenhuma viagem de dia útil**: as 33.860 viagens são 20.656 de sábado + 13.204 de domingo. O feed de 2022/23 tinha 23.323 viagens úteis. O validador oficial **não detecta** isso.
3. Alternativas não cobrem o buraco: OSM tem 9 linhas de ônibus de Fortaleza (contra 325); o GTFS da Metrofor é só trilho; não há GTFS-RT público; os sites oficiais (ETUFOR, Sindiônibus) não são consultáveis por máquina.
4. A licença é ambígua: GTFS "Other (Open)" sem texto; KMZ de horários e de paradas "Non-Commercial"; KMZ de terminais "Not Open".

## 2. Arquivos medidos

| Fonte                   | URL (resumo)                                                     |         Bytes | SHA-256 (início) | Datas                                |
| ----------------------- | ---------------------------------------------------------------- | ------------: | ---------------- | ------------------------------------ |
| GTFS ETUFOR (`feedA`)   | `dados.fortaleza.ce.gov.br/dataset/d6f1e64c…/arquivo_google.zip` |     8.263.085 | `af671538…`      | `Last-Modified` 01/04/2026 13:13 UTC |
| GTFS ETUFOR 2022/23     | espelho MobilityDatabase `mdb-1863`                              |    12.382.297 | —                | calendário 02/12/2022–02/03/2023     |
| GTFS Metrofor (`feedB`) | `info.metrofor.ce.gov.br/gtfs_file`                              |        28.645 | `9d1a0637…`      | `feed_info`: 01/01/2026–31/12/2027   |
| KMZ horários e rotas    | portal, dataset `mapa-horario-rotas-onibus-etufor`               |       796.605 | —                | 03/10/2025                           |
| KMZ paradas             | portal, dataset `mapa-paradas-onibus-fortaleza-outubro-2025`     |       431.691 | —                | 03/10/2025                           |
| KMZ/GeoJSON terminais   | portal (ETUFOR e AMC)                                            | 2.071 / 4.650 | —                | 2024 / 2022 (`ano_ref` divergem)     |

O espelho `mdb-3692` (MobilityDatabase, status `inactive`) tem o **mesmo SHA-256** do arquivo do portal. Os arquivos de out/2025 (`arquivo_gtfs_03.10.2025.zip`) e de nov/2023 (`gtff-202311.zip`) **não são recuperáveis**: o recurso é sobrescrito na mesma URL e o link antigo devolve HTML. O dataset antigo `51afc610…` responde 403.

## 3. GTFS da ETUFOR (abr/2026)

### 3.1 Estrutura e calendário

| Item                       | Medido                                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Linhas / paradas / viagens | 325 (todas `route_type=3`) / 5.490 / 33.860; 1.132.749 `stop_times`; 640 shapes (117.760 pontos)                                              |
| `feed_info.txt`            | **ausente** (sem versão nem validade declaradas)                                                                                              |
| Calendário                 | 3 serviços: `U` (seg–sex), `S` (sáb), `D` (dom); todos 03/04/2026–03/07/2026                                                                  |
| `calendar_dates`           | 21/04, 01/05, 04/06/2026: feriado tratado como domingo (`D` entra, `U` sai)                                                                   |
| Dias até vencer            | **−162** (vencido); 0 lacunas dentro da validade                                                                                              |
| Tarifa                     | 1 `fare_id`, R$ 3,90 para as 325 linhas (não distingue integração/meia). **Não conferida** com fonte oficial                                  |
| Campos recomendados vazios | `trip_headsign` e `direction_id` em 100% das viagens (ida/volta só pelo shape); `stop_code` vazio; `stop_name` é endereço                     |
| Acessibilidade             | `wheelchair_accessible=1` em 96,6% das viagens (não validado em campo)                                                                        |
| Paradas                    | bbox dentro de Fortaleza; 0 coordenadas inválidas/zero; 0 nomes com mojibake real; 29 paradas com "TERMINAL" no nome, todas `location_type=0` |
| `stop_times` sem horário   | 201.229 (17,8%): só pontos de controle têm hora; é preciso interpolar                                                                         |

### 3.2 Cobertura por tipo de dia — o defeito central

| Tipo de dia (dia de referência) | Viagens | Linhas operando | 1ª saída (mediana) | Última saída (mediana) | Linhas com saída após 22h | Após meia-noite |
| ------------------------------- | ------: | --------------: | ------------------ | ---------------------- | ------------------------: | --------------: |
| Dia útil (30/06/2026)           |   **0** |           **0** | —                  | —                      |                         — |               — |
| Sábado (27/06/2026)             |  20.656 |             273 | 05:00              | 23:15                  |                       213 |              40 |
| Domingo (28/06/2026)            |  13.204 |             235 | 05:00              | 23:21                  |                       197 |              36 |

- 45 das 325 linhas (13,8%) **não têm nenhuma viagem** — são linhas de dia útil (ex.: 4, 16, 20, 24, 49, 50, 65, 67, 72, 89, 91, 92).
- Referência cruzada com o KMZ de out/2025, que declara "Viagens Útil" por linha: **265 linhas** têm viagens úteis declaradas (18.191 no total); das 236 linhas do KMZ que aparecem no GTFS, **230 têm viagens úteis no KMZ e nenhuma no GTFS**.
- Datas pedidas ao feed (todas com **0 serviços ativos**): 13/12/2026 (dom), 15/12 (ter), 19/12 (sáb), 31/12, 01/01/2027 e 06–10/02/2027 (Carnaval).
- Horário `24:xx`–`28:xx` é válido em GTFS (madrugada do dia seguinte); a última saída global é `28:28`.

### 3.3 Validador oficial (v9.0.1)

| Feed     | ERROR | WARNING | Avisos relevantes                                                                                                                                                                                                                                                                                                                                     |
| -------- | ----: | ------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ETUFOR   |     0 |  39.515 | `expired_calendar` 3; `trip_coverage_not_active_for_next7_days` 1; `missing_recommended_field` 33.861 (`trip_headsign`); `mixed_case_recommended_field` 5.353; `stop_without_stop_time` 160; `unused_shape` 91; `stops_too_close` 39; `stop_too_far_from_shape` 4; `stops_match_shape_out_of_order` 2; `missing_recommended_file` 1 (`feed_info.txt`) |
| Metrofor |     0 |       4 | `stop_without_stop_time` 2; `missing_recommended_file` 1; `stops_too_close` 1                                                                                                                                                                                                                                                                         |

O validador **não** acusa serviço `U` sem viagens nem queda de 23 mil viagens úteis. Regras próprias de sanidade são necessárias (ver plano §7).

### 3.4 Polos culturais (grade de sáb/dom de jun/2026; coordenadas **aproximadas**, raio 400 m)

| Polo                    | Parada mais próxima | Linhas no raio | Sáb: linhas · última saída no raio · após 22h | Dom: linhas · última saída · após 22h | Passagens sem hora |
| ----------------------- | ------------------: | -------------: | --------------------------------------------- | ------------------------------------- | -----------------: |
| Centro Dragão do Mar    |                54 m |             19 | 18 · 24:26 (linha 52) · 14                    | 17 · 24:29 · 13                       |                12% |
| Theatro José de Alencar |               140 m |             11 | 11 · 24:13 (linha 42) · 5                     | 7 · 24:14 · 4                         |                20% |
| Praça do Ferreira       |                89 m |             21 | 20 · 24:13 (linha 42) · 12                    | 16 · 24:14 · 11                       |                20% |
| Arena Castelão          |               167 m |             14 | 13 · 24:18 (linha 41) · 9                     | 13 · 24:22 · 9                        |                 2% |
| Beira-Mar / Mucuripe    |               167 m |             18 | 17 · 24:33 (linha 52) · 13                    | 16 · 24:35 · 12                       |                17% |

A **forma** do dado responde à pergunta do produto ("que linhas passam perto e qual a última saída?"). A **atualidade** não: a grade é de jun/2026 e não há dia útil. As linhas que servem o raio são quase as mesmas com e sem horário explícito (a interpolação afeta a hora por parada, não o conjunto de linhas).

## 4. Mudança entre publicações (2022/23 → 2026)

| Item                         | 2022/23 (`exportacao.zip`)      | 2026 (`arquivo_google.zip`)     |
| ---------------------------- | ------------------------------- | ------------------------------- |
| Janela do calendário         | 02/12/2022–02/03/2023 (3 meses) | 03/04/2026–03/07/2026 (3 meses) |
| Linhas / paradas / viagens   | 259 / 4.793 / 52.304            | 325 / 5.490 / 33.860            |
| Viagens dia útil / sáb / dom | 23.323 / 17.669 / 11.312        | **0** / 20.656 / 13.204         |
| `route_id`                   | `004`                           | `0004`                          |
| `route_short_name`           | `4-Messejana/Papicu/Cambeba/TJ` | `4`                             |

- Códigos de linha (numéricos, sem zeros à esquerda) mantidos: **253 de 259**; 6 extintos; 72 novos. Comparar por `route_short_name` ou `route_id` bruto dá "0 mantidas" — **o formato do identificador muda entre publicações**.
- `stop_id` é estável: 4.642 dos 4.793 ids antigos (96,8%) ainda existem; 848 novos; 151 removidos; 114 (2,5%) mudaram mais de 50 m.
- As duas janelas medidas têm 3 meses. Com os três arquivos que o MobilityDatabase registrou para a mesma fonte (nov/2023, out/2025, abr/2026), a hipótese é que o feed aberto cobre só parte do tempo; **confirmar com a ETUFOR**.

## 5. Outras fontes

| Fonte                                 | Medido                                                                                                                                                                                                                                                                                                                                                            | Serve para                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| GTFS Metrofor                         | Válido até 31/12/2027; 7 rotas de trilho (Linhas Nordeste/Oeste/Sul, VLT Aeroporto, VLT Cariri…), 64 paradas (21 fora da RMF, no Cariri), 290 viagens. **Um único calendário para todos os dias**: perfil idêntico em terça, sábado, domingo, 31/12, 01/01 e Carnaval (6 linhas; 1ª saída 05:30; última mediana 22:43, global 23:16). `calendar_dates` só de 2025 | Rede de trilho; **não** diferencia domingo/feriado |
| KMZ horários e rotas (out/2025)       | 670 linhas geométricas (ida/volta), 271 códigos de linha; descrição traz tipo, operação (diária/dias úteis/sazonal), operadoras, terminais, extensão, frota e **nº de viagens por tipo de dia** — **sem horários por parada**                                                                                                                                     | Conferir contagem de viagens e linhas sazonais     |
| KMZ paradas (out/2025)                | 5.542 pontos com endereço, bairro, tipo (COMUM 5.144; SELETIVA 353; BRS-FOR 9), vistoria, posto de controle; o `name` é o `stop_id`: **5.339 de 5.490 ids do GTFS (97%)** casam                                                                                                                                                                                   | Enriquecer paradas (licença NC)                    |
| Terminais (KMZ ETUFOR + GeoJSON AMC)  | 10 pontos "Terminal Fechado"; GTFS tem 29 paradas com "TERMINAL" no nome; anos de referência divergem (2024 × 2022); licença "Not Open"                                                                                                                                                                                                                           | Referência de terminais de integração              |
| OpenStreetMap                         | **9** relações `route=bus` em Fortaleza (todas com `ref`; 1 com `opening_hours`) e **1.044** `highway=bus_stop`, contra 325 linhas e 5.490 paradas                                                                                                                                                                                                                | Conferência pontual de paradas (19%), nunca grade  |
| GTFS-RT / AVL                         | MobilityDatabase não lista feed em tempo real para Fortaleza; o portal só tem amostra de GPS de 2015                                                                                                                                                                                                                                                              | Nada atual                                         |
| Históricos 2012–2015, bilhetagem 2014 | XML/RAR/XLS (CC-BY-SA), até ~330 MB por mês de bilhetagem                                                                                                                                                                                                                                                                                                         | Sem valor para o app                               |
| ARCE (intermunicipal)                 | GTFS listado (`GTFS_Arce_01082025.zip`), status `inactive` no MobilityDatabase — **não auditado**                                                                                                                                                                                                                                                                 | Linhas metropolitanas (fora do escopo agora)       |

Inventário do portal: 640 datasets; organização ETUFOR com 24; 53 conjuntos relevantes a transporte entre os resultados.

## 6. Acesso, robots e licenças

| Verificação                                                                  | Resultado                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `robots.txt` de `dados.fortaleza.ce.gov.br`                                  | `Disallow: /api/`, `/revision/`, `/dataset/rate/`, `/dataset/*/history`; **`Crawl-Delay: 10`**. A URL de download do recurso **não** está bloqueada                                                       |
| Download e página do dataset a partir de BR, EUA e Alemanha (check-host.net) | HTTP 200 nos três                                                                                                                                                                                         |
| Feed da Metrofor a partir de BR, EUA e Alemanha                              | HTTP 200 nos três (o rótulo "geoblocked" do MobilityDatabase **não se reproduziu**; repetir a partir do CI)                                                                                               |
| `etufor.ce.gov.br`                                                           | DNS resolve localmente, mas falha nos três nós (timeout / sem rota / sem dispositivo); `etufor.fortaleza.ce.gov.br` não resolve                                                                           |
| `sindionibus.com.br` / `www.sindionibus.com.br`                              | apex: **403** (Cloudflare) nos três nós; `www`: timeout                                                                                                                                                   |
| GET condicional no recurso do GTFS (`If-None-Match`, `If-Modified-Since`)    | O servidor **ignora** e devolve 200 completo; `HEAD` devolve `ETag`, `Last-Modified` e `Content-Length`                                                                                                   |
| Licença no CKAN                                                              | GTFS `other-open` (sem URL/termo); KMZ horários e paradas `other-nc`; terminais `other-closed`; contato: `ti@etufor.ce.gov.br`; metadados incoerentes ("referente ao mês 010/2025" num recurso "03/2026") |

**Conduta desta medição (divulgação).** O inventário usou a API CKAN `…/api/3/action/*` (`package_list`, `organization_list`, `package_search`, `package_show`, `organization_show`; cerca de 40 chamadas manuais em 12/12/2026) **embora o `robots.txt` proíba `/api/`** para `User-agent: *`. Foi levantamento único, sem repetição; o pipeline futuro **não pode** repeti-lo (só URL de recurso + `HEAD`, 1 consulta/dia, bem abaixo do `Crawl-Delay`). Também foram baixados uma vez o GTFS, os 3 KMZ e 1 GeoJSON. Não houve tentativa de contornar o 403 do Sindiônibus nem acesso a endpoints não documentados.

## 7. Limites da medição

- Uma rede só (a máquina do autor) + 3 nós do check-host.net; sem teste a partir de runner de CI.
- Coordenadas dos polos são **aproximadas** (conferidas pela parada mais próxima, 54–167 m).
- Última saída "no raio" usa só passagens com horário explícito, sem interpolação.
- Buscadores (DuckDuckGo, Bing, Mojeek) bloquearam as consultas automatizadas: não foi possível descobrir por busca outras fontes (aplicativos, e-SIC, tarifa vigente, comunicados de reforço). **Podem existir fontes não listadas aqui.**
- Não foi auditado o conteúdo real de dia útil, porque ele não existe no arquivo; o perfil de sáb/dom é de jun/2026 e não prova que a operação atual seja igual.
- A tarifa do feed (R$ 3,90) não foi comparada com ato oficial.
