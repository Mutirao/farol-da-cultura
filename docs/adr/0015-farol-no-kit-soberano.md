# ADR-0015: Farol como peça "Agenda e espaços" do kit soberano

- **Status atual:** Parcialmente substituído pelo [ADR-0016](0016-farol-no-base-mutirao.md) (P3, P4).
- **Status:** Aceito quanto à direção (propostas P1 a P6). Lucas aceitou o plano em 24/12/2026 ("aceito, pode seguir com as recomendadas"). A implementação depende das tarefas e dos gates do plano. Este ADR não autoriza commit, push, deploy, migração no Supabase hospedado nem cliente novo no Dex.
- **Substituição parcial:** a P2 foi invertida pelo [ADR-0017](0017-app-da-organizacao-e-este-app.md) em 29/12/2026.
- **Data:** 2026-12-24
- **Decisores:** Lucas
- **Requisitos:** tarefa T0 do plano "Farol no kit soberano" (`.omh/plans/2026-12-24T034100212112Z-farol-no-kit-soberano-a-pe-a-agenda-e-espa-os-9108a7.md`)
- **Referências:** [ADR-0009](0009-ecossistema-institucional.md), [ADR-0010](0010-fontes-oficiais-de-mapas-e-fluxo-da-agenda.md), [ADR-0013](0013-contrato-de-leitura-schema-org.md), [contrato de leitura v1](../contrato-schema-org-v1.md); no kit, `soberania-digital/planejamento/SUPER-APP.md` e o plano do piloto (`planejamento/.omh/plans/2026-12-23T220700961745Z-…-a98b3d.md`).

## Contexto

O kit soberano junta o login único (`id.soberania.digital`), as peças em quatro direções e "o app da sua organização". O app tem um código só, e cada organização tem um `org/<id>.json` com a própria configuração. O lançamento é no fim de janeiro de 2027, e o piloto com 2 organizações vai de fevereiro a julho. Em "Decidir e mapear", o kit tem hoje o Decidim e o Mapas (`mapas.tec.br`). Para eventos e espaços, isso quer dizer o Mapas sem mais nada.

Lucas decidiu em 24/12/2026 que o Farol é parte do ecossistema e pode ser uma organização que usa o kit. A condição é que exista um módulo ou seção que trate eventos e espaços de forma tão específica quanto o Farol já faz. O que o Farol já faz e o kit não tem:

- agenda com ocorrências;
- várias instâncias oficiais (`instancias_oficiais`), com cobertura e fuso;
- procedência e destaque;
- curadoria;
- avisos de alteração e cancelamento;
- rotas, convite e favoritos;
- o contrato público em JSON-LD.

Fatos lidos em 24/12/2026:

- `id.soberania.digital` já responde com o issuer próprio.
- O Dex não tem nenhum cliente do Farol.
- O contrato v1 não filtra por organização.
- O app público do Farol não tem login.
- O painel entra por código no Supabase do próprio Farol, que é um projeto separado do `base.mutirao.org.br` do kit.
- O `mapas.tec.br` é ao mesmo tempo o Mapas do kit e uma das três fontes oficiais do Farol.

## Decisão

A pilha do Farol passa a ser a peça **"Agenda e espaços"** do kit, em "Decidir e mapear", ao lado do Mapas. A escrita continua sempre no Mapas.

| #   | Decisão                                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | A peça é a pilha do Farol: projeção no Supabase alimentada pelas instâncias de Mapas, contrato JSON-LD, painel de curadoria e workers.                                                                           |
| P2  | O app do Farol fica configurável por organização (marca e recorte) e é a seção que o app do kit abre. O app do kit mostra só um resumo dos próximos eventos, lido do contrato, com link para a página do evento. |
| P3  | O Farol mantém o Supabase próprio e continua controlador dos próprios dados. O núcleo pode rodar outra instância da mesma pilha para quem aderir sem instância própria.                                          |
| P4  | Só o painel entra pela Conta da Rede. O código por e-mail continua como reserva até o login novo passar no teste. O app público segue sem login. As contas do app Flutter legado não mudam.                      |
| P5  | Antes do lançamento (30/01/2027), só entram fatias de leitura que não tocam o build de `farol.app.br`. O Farol fica congelado de 25/01 a 15/02/2027 (Carnaval de 6 a 10/02). O resto vem depois.                 |
| P6  | O Farol é uma das 2 organizações do piloto de fevereiro a julho de 2027, com o termo de adesão.                                                                                                                  |

**Recorte por organização.** O recorte fica numa tabela de configuração (`public.organizacoes`) e chega às RPCs por um parâmetro novo e opcional. É o contrato v1.1, aditivo: sem o parâmetro, a resposta é a mesma do v1. Organização inexistente dá erro, nunca devolve a agenda inteira. Recorte vazio devolve lista vazia.

## Consequências

- Qualquer organização do kit ganha a agenda com a profundidade do Farol, sem fork e sem refazer a tela dentro do app do kit.
- O ADR-0009 continua valendo: a agenda é projeção das instâncias de Mapas. Quem quer publicar evento publica no Mapas, já logado pela Conta da Rede.
- O contrato de leitura ganha um consumidor novo (o app do kit) e passa a ter compromisso de compatibilidade com binários de loja antigos.
- O Supabase do Farol recebe mais leitura. O app do kit guarda cache no servidor.
- O caminho do login do painel pela Conta da Rede ainda não foi testado. A sondagem T4a decide entre provedor OIDC próprio, autenticação de terceiros e troca de token pelo Dex.
- Fica fora deste ADR: o app Flutter legado e as contas do `idm-api`, o login no app público e a publicação da agenda no fediverso.

## Alternativas consideradas

- **Melhorar o próprio Mapas e o Farol só consumir:** recusada. Refaria ocorrências, procedência, avisos e filtros que já existem e têm teste.
- **Peça nova no kit:** recusada pelo mesmo motivo.
- **Refazer a seção dentro do app do kit, lendo o JSON-LD:** recusada. Duplica a tela, e as duas versões divergem.
- **O Farol virar o PWA do kit com `org=farol`:** recusada. Perde as lojas e o nativo.
- **Mover os dados para o `base.mutirao.org.br`:** recusada. Mistura controladores e põe o Carnaval em risco.
- **Login no app público já agora:** adiada para depois do piloto.
