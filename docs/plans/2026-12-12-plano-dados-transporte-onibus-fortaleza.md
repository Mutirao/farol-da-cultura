# Plano de dados de transporte público por ônibus de Fortaleza

> **Estado:** Vigente a partir de 12/12/2026. Plano de pesquisa e sistematização; **não autoriza** implementação, coleta contínua nem ativação de dado de ônibus no app. A **Etapa 1 (auditoria de fontes) foi executada em 12/12/2026**; evidência em [`relatorios/transporte-onibus-fortaleza-medicao.md`](../relatorios/transporte-onibus-fortaleza-medicao.md). As demais etapas dependem dos gates da §6.
> **Legenda:** `[medido]` = medido em 12/12/2026 e reproduzível (`scripts/transporte/auditar_gtfs.py`); `[inferred]` = decisão deste plano; `[não verificado]` = não foi possível nesta rodada.
> **Liga-se a:** [Plano de melhorias do app](2026-12-11-plano-melhorias-app-pesquisa.md) (E2.1, "Como chegar" por ônibus com volta considerada) e à direção Carnaval 2027 do [roadmap](../ROADMAP.md) (06–10/02/2027).

## 1. Objetivo e limite

Responder, com dado de fonte oficial, duas perguntas do produto:

1. **Perto deste local, que linhas passam e qual a última saída programada?** (rede + grade de horários)
2. **Qual o reforço e o último ônibus oficial para este evento/polo?** (aviso operacional, não grade regular)

Fora de escopo: roteador/planejador de viagem (o app já abre rota por modo `transit` no mapa do sistema), tempo real, ônibus intermunicipal, bilhetagem.

## 2. Camadas e o que existe de fato `[medido]`

| Camada                  | Fonte candidata                       | Estado real em 12/12/2026                                                                                                         |
| ----------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Rede (linhas, paradas)  | GTFS ETUFOR (portal de dados abertos) | 325 linhas, 5.490 paradas, 640 shapes; válido estruturalmente (0 ERROR). `stop_id` estável (96,8% entre 2022 e 2026)              |
| Grade de horários       | mesmo GTFS                            | **Vencido há 162 dias** (calendário 03/04–03/07/2026) e **sem nenhuma viagem de dia útil**; só sábado (20.656) e domingo (13.204) |
| Reforço / último ônibus | comunicados da ETUFOR/Prefeitura      | Não há fonte estruturada; sites oficiais inacessíveis por máquina (ETUFOR sem resposta; Sindiônibus 403 Cloudflare)               |
| Tarifa                  | `fare_attributes` do GTFS             | R$ 3,90 único para as 325 linhas, **não conferido** com ato oficial                                                               |
| Trilho                  | GTFS Metrofor                         | Válido até 31/12/2027, mas 7 rotas e **um calendário para todos os dias** (domingo, feriado e Carnaval iguais)                    |
| Tempo real              | —                                     | Nenhum GTFS-RT público; só amostra de GPS de 2015                                                                                 |
| Plano B colaborativo    | OpenStreetMap                         | 9 relações de ônibus e 1.044 paradas (contra 325 e 5.490): serve só para conferir paradas                                         |

## 3. Riscos medidos, em ordem

| #   | Risco                                                | Evidência `[medido]`                                                                                                                                      | Mitigação                                                                                      |
| --- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| R1  | Feed aberto vencido: zero serviço hoje e no Carnaval | `expired_calendar`; 0 serviços em 13/12, 15/12, 19/12, 31/12, 01/01 e 06–10/02/2027                                                                       | E2: pedir à ETUFOR o feed vigente; plano B (§6); sanidade S1 bloqueia uso                      |
| R2  | Grade sem dia útil                                   | `U` com 0 viagens; 45 linhas (13,8%) sem viagem; KMZ declara viagens úteis em 265 linhas; feed de 2022/23 tinha 23.323. O validador oficial **não** acusa | Sanidade S2–S4 e S7 (regras próprias); pedir ao órgão o arquivo completo                       |
| R3  | Licença/termos ambíguos                              | GTFS "Other (Open)" sem texto; KMZ horários/paradas "Non-Commercial"; terminais "Not Open"                                                                | Pedir termo por escrito antes de publicar dado derivado; não versionar nem redistribuir KMZ    |
| R4  | `robots.txt` e conduta                               | `Disallow: /api/` e `Crawl-Delay: 10`; a Etapa 1 usou ~40 chamadas à API CKAN (divulgado no relatório §6)                                                 | Pipeline só com URL do recurso + `HEAD` (1/dia); preflight de `robots`; user-agent com contato |
| R5  | Identificadores mudam entre publicações              | `route_id` `004`→`0004`; `route_short_name` `4-Messejana…`→`4`; comparar bruto dá "0 linhas mantidas", comparar por código numérico dá 253 de 259         | Chave canônica da linha = código numérico sem zeros (S8)                                       |
| R6  | Sem histórico na fonte                               | O CKAN sobrescreve o mesmo recurso; datasets antigos 403/HTML; arquivos de out/2025 e nov/2023 irrecuperáveis                                             | Arquivar cada zip por SHA-256 em armazenamento privado                                         |
| R7  | Carnaval/feriado não estão na grade regular          | `calendar_dates` trata feriado como domingo; Metrofor usa um calendário único                                                                             | Reforço e último ônibus por evento vêm de aviso editorial (Etapa 3), não do GTFS               |
| R8  | Dado grande demais para o plano Free                 | `stop_times` bruto: 1,13 M linhas / 44,6 MB de CSV                                                                                                        | Guardar só resumo por parada × tipo de dia, não o bruto (§5)                                   |
| R9  | Geoblock/CI                                          | Metrofor responde 200 de BR/EUA/Alemanha; o rótulo "geoblocked" do MobilityDatabase não se reproduziu                                                     | Repetir o `HEAD` a partir do runner do CI na Etapa 4                                           |

## 4. Decisões propostas

- **D-T1** `[inferred]` Fonte primária de rede e grade = **GTFS oficial da ETUFOR**, não OSM, não raspagem de app/site. Trilho (Metrofor) só como camada separada e rotulada.
- **D-T2** `[inferred]` **Sem raspagem** de Sindiônibus, ETUFOR ou aplicativos de terceiros sem autorização escrita (mesma política do §12 do [plano dos crawlers](2026-11-19-gitnexus-plan-crawler-quatro-fontes.md)). Cloudflare/403 não se contorna.
- **D-T3** `[inferred]` O produto **só exibe horário de ônibus** se o feed ativo passar nas regras da §7 **e** tiver validade ≥ 30 dias; senão mantém o aviso atual e o link de rota.
- **D-T4** `[inferred]` Reforço/último ônibus de evento = **curadoria humana** com URL oficial e vigência, independente do GTFS (começa já, Etapa 3).
- **D-T5** `[inferred]` Todo rótulo de horário diz "programado, pode variar" e mostra a data de validade da grade.

## 5. Modelo canônico mínimo `[inferred]`

Adotar **GTFS como esquema de entrada** (rede e grade) e guardar no banco só o que o produto consulta:

- `fonte_versao`: `fonte`, `url`, `sha256`, `coletado_em`, `valido_de`, `valido_ate`, `licenca_declarada`, `resultado_sanidade` (`aprovado`/`reprovado`), `ativo`.
- `parada`: `stop_id` (estável), nome/endereço, lat/lon, `terminal` (bool).
- `linha`: **código canônico** (numérico sem zeros), nome, operação sazonal/diária.
- `linha_parada_dia`: resumo por linha × parada × tipo de dia (`util`/`sabado`/`domingo`): `primeira`, `ultima` (com interpolação de horários ausentes; aceita `24:xx`), `n_saidas`. Ordem de 10⁵ linhas, sem `stop_times` bruto.
- `tarifa` (valor, tipo, vigência, URL do ato) e `aviso_operacional` (polo/linha, tipo reforço/desvio/último ônibus, vigência, URL oficial) — este reaproveita o aviso `tipo: transporte` que o painel e o app já têm.
- Toda tabela nova segue `farol-rls`: `GRANT` explícito, RLS e pgTAP na mesma migração. Dado de ônibus é público de leitura; escrita só por pipeline/painel.

## 6. Etapas e gates

| Etapa  | O quê                                                                                                                                                                                                                       | Quem             | Estado                                                                                       |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------- |
| **E1** | Auditoria de fontes: inventário, download, validação oficial, sanidade, cruzamentos, acesso, licença                                                                                                                        | agente           | **Feita 12/12/2026**                                                                         |
| **E2** | **Destravar a fonte**: e-mail a `ti@etufor.ce.gov.br` (contato publicado no portal) + pedido de acesso à informação (texto no Anexo A); pedir também via SeCult Fortaleza, contraparte do ciclo Carnaval 2027 na Prefeitura | **humano**       | Pendente — **protocolar até 18/12/2026** (resposta legal em 20 dias, +10: ~07/01–17/01/2027) |
| **E3** | **Avisos operacionais** de reforço/último ônibus por polo e evento, via painel (`tipo: transporte`), com fonte oficial citada e vigência                                                                                    | humano + painel  | Pode começar já, independe do GTFS                                                           |
| **E4** | **Pipeline offline** (pacote próprio, padrão `farol-connector`): `HEAD` diário, baixa só se o `ETag`/`Last-Modified` mudou, arquiva zip, roda validador oficial + sanidade §7, grava `fonte_versao`                         | agente (após G1) | Bloqueada por G1                                                                             |
| **E5** | **Modelo e consulta** no Supabase (§5) + RPC `linhas_proximas(lat, lon, raio_m, data)`; sem tela até G3                                                                                                                     | agente (após G2) | Bloqueada por G2                                                                             |
| **E6** | **Operação**: alerta quando `valido_ate < hoje + 15 dias`; runbook "feed vencido ou reprovado → manter aviso e link"; reimportação a cada publicação                                                                        | agente + humano  | Depois de E5                                                                                 |

Antes de qualquer PR das etapas E3–E6, registrar a tarefa no `docs/ROADMAP.md` (proposta: "U8/E2.1 — dados de transporte" e "avisos de transporte do Carnaval"); todo PR = uma tarefa, com CI verde.

**Gates**

- **G1 (fim de E2):** feed **vigente e com dia útil** + **termo de uso/licença por escrito** (cobre app público e dado derivado). Se não houver resposta até **15/01/2027**, aplicar o **plano B** e não esperar mais para o Carnaval.
- **G2 (fim de E4):** um feed real arquivado passa em S1–S8 em ambiente isolado, sem tráfego de produção, e o pipeline reprova de forma comprovada o feed de 12/12/2026 (fixture "feed vencido sem dia útil").
- **G3 (antes de mostrar no app):** decisão de produto sobre cópia/rótulo (D-T5) e validade ≥ 30 dias; medição de custo de lista/mapa conforme a skill `farol-performance` (ADR-0002/0003 ainda inexistentes).

**Plano B (se G1 não vier a tempo)** `[inferred]`: (a) manter `detalhe.rotaOnibus` e o aviso `avisoUltimoOnibus`, que continuam corretos; (b) E3 para uma **lista fechada de polos prioritários do Carnaval**, com reforço/último ônibus de comunicado oficial; (c) Metrofor só para trilho e **sem** prometer domingo/feriado; (d) **não** usar OSM como grade nem raspar sites oficiais.

## 7. Regras de sanidade do pipeline (limiares da medição)

O validador oficial não basta (R2). Um feed só vira `ativo` se passar em **todas**; o feed de 12/12/2026 reprova em S1–S4 e S7.

| #   | Regra                                                                                                        | Feed de 12/12/2026                   | Referência boa                                     |
| --- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------ | -------------------------------------------------- |
| S1  | Último dia com serviço ≥ hoje + 30 dias                                                                      | **−162** dias                        | —                                                  |
| S2  | Dia útil com ≥ as linhas e as viagens do sábado                                                              | 0 de 273 linhas; 0 de 20.656 viagens | 2022/23: 249 ≥ 220 linhas; 23.323 ≥ 17.669 viagens |
| S3  | Viagens por tipo de dia não caem mais de 30% contra a versão arquivada anterior                              | dia útil −100% (23.323 → 0)          | sáb/dom +17%                                       |
| S4  | Linhas sem nenhuma viagem ≤ 5%                                                                               | 45 de 325 = **13,8%**                | —                                                  |
| S5  | 100% das coordenadas na bbox da RMF; `stop_id` mantido ≥ 90% contra a versão anterior                        | 0 fora; 96,8%                        | passa                                              |
| S6  | Validador oficial sem ERROR **e** sem `expired_calendar` / `trip_coverage_not_active_for_next7_days`         | 3 + 1 ocorrências                    | —                                                  |
| S7  | Linha com viagem útil declarada no KMZ de referência (se a licença permitir) tem ≥ 1 viagem útil no GTFS     | 230 violações                        | —                                                  |
| S8  | Mapeamento por código canônico mantém ≥ 90% das linhas da versão anterior; formato de `route_id` não é chave | 253 de 259 (97,7%)                   | passa                                              |

## 8. O que muda (e o que não muda) no produto

- **Hoje:** o evento tem rota por modo (`urlRotaModo`, `transit`) e o aviso `detalhe.avisoUltimoOnibus` ("horário oficial de reforço e último ônibus por polo ainda indisponível"). Com os dados medidos, **o texto continua correto e deve ficar** até G3.
- **Carnaval 2027:** reforço e último ônibus **não** estão no GTFS regular (R7). O caminho viável é E3, com comunicado oficial por polo.
- **Depois de G3:** "linhas perto do local" e "última saída programada (útil/sáb/dom)", com rótulo e validade (D-T3/D-T5). A forma do dado já responde a isso: em jun/2026, sábado, 11–21 linhas atendiam cada polo cultural medido, com última saída entre `24:13` e `24:33` (relatório §3.4).

## 9. Pendências e o que não foi verificado

- **Atualidade real da grade** — sem dia útil no arquivo; sáb/dom de jun/2026 não provam a operação de hoje.
- **Cadência de publicação da ETUFOR** — só há duas janelas de 3 meses medidas (2022/23 e 2026) e três datas de arquivo conhecidas (nov/2023, out/2025, abr/2026); confirmar na E2.
- **Tarifa vigente, e-SIC/Fala.BR, aplicativos e comunicados de reforço** — buscadores bloquearam a descoberta automatizada; pode haver fontes que este plano não listou.
- **ETUFOR e Sindiônibus** — inacessíveis por máquina em 12/12/2026; não se sabe se é queda temporária ou bloqueio.
- **GTFS-RT/AVL** — não há público; perguntar à ETUFOR (E2).
- **Geoblock a partir do CI** — não testado de runner real.
- **ARCE (intermunicipal)** — não auditado; só importa se o escopo incluir a RMF.
- **Licença** — ninguém verificou se "Non-Commercial" afeta um app público de cultura; decisão **humana**, com a organização responsável.

## Anexo A — texto-base do pedido à ETUFOR (e-mail e pedido de acesso à informação)

> **Assunto:** Pedido de arquivo GTFS vigente e termos de uso — Farol da Cultura (Carnaval 2027)
>
> Somos [organização responsável] e desenvolvemos o aplicativo público Farol da Cultura, que reúne a agenda cultural de Fortaleza. Ao consultar o portal de dados abertos, verificamos que o arquivo "Especificação Geral de Feed de Trânsito – GTFS 03/2026" (publicado em 01/04/2026): (a) tem calendário de 03/04/2026 a 03/07/2026, já vencido; e (b) não contém viagens para o `service_id` de dias úteis (`U`), apenas sábado (`S`) e domingo (`D`).
>
> Solicitamos: 1) o GTFS vigente e completo, com dias úteis, e a data prevista da próxima publicação; 2) a periodicidade e a janela de validade com que a ETUFOR publica o feed; 3) o termo de uso/licença aplicável (atribuição, uso em aplicativo público, dado derivado como "última saída programada"); 4) o canal oficial para reforços e último ônibus de eventos (Carnaval 2027, 06 a 10/02/2027); 5) se existe feed em tempo real (GTFS-RT/AVL) ou previsão de publicá-lo; 6) o ato oficial da tarifa vigente.
>
> Citaremos a ETUFOR como fonte e não faremos coleta fora do arquivo publicado. Contato: [nome, e-mail, telefone].
