# Plano de melhorias do app a partir da pesquisa Farol

> **Estado:** Vigente a partir de 11/12/2026. Detalha o lado de produto/UX do app (`U8`), não autoriza implementação nem ativação de dados. Complementa — não substitui — [`PLANO-UNIFICADO-2026-11-16.md`](../PLANO-UNIFICADO-2026-11-16.md) §U8.
> **Origem:** relatório de pesquisa "Farol da Cultura — Relatório final de pesquisa" (`farol.md` na raiz, 2.115 linhas, **ainda não versionado** — ver §8, item D0.4). Dados: 10 entrevistas + 300 avaliações de loja + 5 apps comparados + 84 problemas heurísticos em 6 tarefas.
> **Legenda:** `[relatório]` = achado do `farol.md`; `[app]` = estado conferido neste repositório; `[inferred]` = decisão deste plano; `T1–T6` = tarefas da avaliação heurística; `P1/P2/P3` = severidade Nielsen (3–4 / 2 / 1).

## 1. O que este plano é e não é

É a ordem de trabalho para transformar 8 propostas da pesquisa em telas e correções do `apps/app`, mantendo a higiene de usabilidade **dentro** de cada entrega, em vez de numa fase "arruma tudo depois" que nunca tem prioridade.

Não é: redesign de marca, campanha de marketing, curadoria de eventos nem promessa de que as 8 propostas viram código — 6 delas dependem de dado que o app ainda não tem (§8).

## 2. Base de evidência — e o que cada método pode provar

| Método             | n                                                       | Responde                                 | Não prova                                           |
| ------------------ | ------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------- |
| Entrevistas        | 10 pessoas, **só não-usuários**, 23–31 anos, 8 bairros  | como descobrem, decidem e desistem de ir | uso real do app; a cidade                           |
| Avaliações de loja | 300 coletadas, 52 lidas (Sympla 37, Fever 7, Shotgun 8) | dores e elogios em apps parecidos        | frequência; causalidade                             |
| Benchmarking       | 5 apps × 12 critérios                                   | o que já existe e onde outros travam     | qualidade das funções                               |
| Heurística         | 5 avaliadores × 6 tarefas, 84 problemas                 | onde o **Farol de então** trava          | comportamento de usuário (inspeção, não observação) |

Placar das 7 hipóteses `[relatório]`: confirmadas — redes sociais como canal (10/10), companhia pesa (10/10), rotina define quando sair (7/10), barreiras de dinheiro/tempo/deslocamento/segurança (10/10); parciais — múltiplas fontes (9/10), convite leva a evento fora do habitual (8/10), falta de informação gera dúvida (6/10).

Temas por força `[relatório]`: **fortes** (4 frentes) informação dispersa/busca difícil · influência social · distância/preço/segurança · acompanhar artistas e espaços · rotina e tempo. **Moderados** preço/local/horário para decidir · cadastro como barreira.

As 8 propostas e sua aderência declarada `[relatório]`:

| #   | Proposta                          | Tipo            | Aderência      |
| --- | --------------------------------- | --------------- | -------------- |
| 1   | Busca e filtros                   | melhoria        | alta           |
| 2   | Informações de entrada e compra   | melhoria        | alta           |
| 3   | Horários, mapa e rotas            | nova + melhoria | alta           |
| 4   | Compartilhar nos canais já usados | nova            | alta           |
| 5   | Seguir artistas e espaços         | nova            | alta           |
| 6   | Funções de socialização           | nova            | **indicativa** |
| 7   | Agenda, lembretes e favoritos     | nova + melhoria | **indicativa** |
| 8   | Notificações                      | nova            | **indicativa** |

## 3. Regras de leitura

1. **Aderência alta → constrói.** Núcleo sustentado por 3–4 fontes e por evidência direta no app.
2. **Aderência indicativa → testa antes.** 6, 7 e 8 têm respaldo parcial/indireto (socialização: nenhuma menção nas 52 avaliações; lembretes e avisos: só benchmark). Não viram tela sem sinal de demanda (E4, §6).
3. **A heurística é de outro build.** Os 84 problemas foram levantados no Farol anterior, não no `apps/app` atual `[app]`. **Porte obrigatório:** antes de abrir tarefa, reexecutar o item no build atual e registrar "existe / não existe / mudou". Resolve dois riscos de uma vez: trabalho fantasma (cadastro, avaliação por emoji e "voltar fecha o app" **não existem** no app atual: não há login, avaliação nem header legado) e regressão silenciosa do que já estava certo (busca com rótulo, limpar filtros, contagem de resultados).
4. **Dado ausente não se inventa.** Preço existe na fonte (`preco`, `gratuito`); lote, onde comprar e contato **não existem** no modelo `[app]` (§8, D1.3). A tela mostra o que a fonte tem e declara o resto como indisponível, até a curadoria passar a capturar.

## 4. O plano em 4 etapas

Cada etapa = um PR por tarefa (regra do `AGENTS.md`), com branch próprio. As "pedras" listadas entram **no mesmo PR** da tela que as contém; não viram backlog separado.

**Estado em 12/12/2026** (código e testes de unidade; telas conferidas no navegador, **ainda não em aparelho iOS/Android**). A identidade visual nova do Lab.Público (Figma: splash, Início, azul/amarelo/ameixa) foi aplicada ao `apps/app` junto com E1/E2, sem mudar o escopo deste plano.

| Tarefa | Estado       | O que existe / o que falta                                                                                                                                                                                                                                                                       |
| ------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1.1   | Feita (app)  | Campo em pílula com rótulo e `×` na Início, na Agenda e no Mapa, busca tolerante a acento e a 1 erro.                                                                                                                                                                                            |
| E1.2   | Feita (app)  | Chips dos filtros ativos (removíveis), multi-seleção de categorias, dia específico, preço, distância, localização pedida por gesto, botão `Ver N eventos`. Agenda e Mapa usam os mesmos filtros (contexto compartilhado).                                                                        |
| E1.3   | Feita (app)  | Um cartão por série: registros da fonte com o mesmo nome (sem acento/caixa) e o mesmo espaço na primeira data viram um evento com todas as datas e `+N datas`; no Mapa, um espaço lista cada série uma vez. Sessão repetida conta uma só; nome igual em outro espaço, ou sem espaço, não se une. |
| E1.4   | Parcial      | Data/hora com hierarquia, preço, classificação e fonte oficial no topo. Lote, pagamento e contato da produção seguem sem dado (D1.3).                                                                                                                                                            |
| E2.1   | Parcial      | `Como chegar` com carro, transporte público, bicicleta e a pé, horário de ida e volta e `Copiar endereço`. A localização vale 15 min (Mapa-4): depois disso o app não ordena nem filtra por onde a pessoa estava. Falta o mapa em tela cheia.                                                    |
| E2.2   | Feita (app)  | `Chamar amigos`: mensagem editável, WhatsApp, copiar link e folha do sistema. O link é o da web (`EXPO_PUBLIC_WEB_URL`, HTTPS) ou, sem ele, o da fonte oficial.                                                                                                                                  |
| E3/E4  | Não iniciada | Seguir e socializar exigem conta ou contrato de dado (D3, D3.1); o app continua sem login.                                                                                                                                                                                                       |

### E1 — Achar e decidir (propostas 1 + 2, "Agora")

Toca as mesmas telas: Agenda (lista+busca+filtros), Mapa, Evento, Espaço. É o único bloco com P1 em todas as frentes de evidência.

| Tarefa | Entrega                                                                                                                                                                                                       | Contexto                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| E1.1   | Busca com rótulo visível no topo, tolerante a erro de digitação e acento, com estado vazio explicado, limpar termo e sugestões; busca também no Mapa                                                          | 4/10 dizem que a programação é dispersa; busca que falha é motivo de abandono nas lojas                                             |
| E1.2   | Filtros no mesmo fluxo: chips do que está ativo, multi-seleção por campo, data específica além dos períodos prontos, localização achável, acessibilidade sem opções repetidas, botão "Aplicar" (não "Salvar") | Sympla é a referência (categoria, data, preço); heurística: filtros isolados entre abas                                             |
| E1.3   | Uma linha por evento com "N sessões", inclusive no Mapa (marcador)                                                                                                                                            | Heurística: cada sessão aparece como evento separado; marcador reúne 2 sessões e só uma abre                                        |
| E1.4   | Bloco de entrada no topo do evento: data/hora com hierarquia, preço, tipo de ingresso, onde comprar, pagamento, contato da produção, classificação etária junto da data                                       | Heurística: página não informa preço nem onde comprar; entrada e classificação no fim. Preço aparece em 19 notas de 7 participantes |

Pedras de E1 (id do relatório → correção):

| Origem                    | Pedra                                                                                                                | Correção no PR                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| T3-1                      | Uma letra errada/acento zera a busca                                                                                 | normalizar + tolerância (acento já coberto por `semAcento` `[app]`; erro não)         |
| T3-2                      | Busca sem resultado deixa área em branco                                                                             | estado vazio com saída ("limpar", "tentar categoria")                                 |
| T3-4                      | Tela de busca se chama "Filtrar"                                                                                     | um só nome para busca e filtro                                                        |
| T3-5/6                    | Sem sugestões, sem limpar tudo                                                                                       | sugestões + botão de limpar                                                           |
| T5-1/2/6/8/9/10           | Localização escondida, só períodos prontos, acessibilidade repetida, sem multi-seleção, "Ver mais" ambíguo, "Salvar" | reescrita dos filtros em E1.2                                                         |
| T5-3/4/5/7                | Contraste da lista, espaços duplicados, classificação só "+16", sem ordenação                                        | contraste por token, dedupe, faixa etária completa, ordenação explícita               |
| T2/T4/T5 Início-1/2/3/4/6 | "Filtrar" discreto, filtros aplicados invisíveis, "Ver todos" no mesmo espaço, cards iguais, destaques sem critério  | botão de filtro junto da busca, chips ativos, seção de espaços com hierarquia própria |
| T2 Agenda-1/2/3/4         | Lupa com estrela, sessão duplicada, agenda sem filtros, período confuso                                              | E1.1/E1.2/E1.3                                                                        |
| T2 Evento-1/2/3           | Data/hora pequena, sem preço, entrada no fim                                                                         | E1.4                                                                                  |
| T2 Espaço-5               | Hierarquia e consistência divergem do evento                                                                         | mesmo componente de bloco de entrada                                                  |
| Transversal               | Aba ativa muda só a cor do texto                                                                                     | ícone preenchido + `selected` real                                                    |

Pronto quando: busca acha o evento com acento errado e com 1 erro de digitação; os 6 fluxos da heurística (T1–T6) não têm P1 reincidente nos pontos tocados; existe teste de `filtrar`/`datasFiltradas` para os novos casos; contagem de resultados continua correta.

### E2 — "A saída cabe?" (propostas 3 + 4, "Próximo")

| Tarefa | Entrega                                                                                                            | Contexto                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| E2.1   | Data/hora com hierarquia, mapa em tela cheia, "Como chegar" por carro/ônibus/bicicleta/a pé, com volta considerada | Local, distância e transporte é o maior tema do diagrama: 35 notas, 8 participantes; Eventbrite é a referência |
| E2.2   | Compartilhar com mensagem editável + link do evento e "copiar link"                                                | 7/10 ligam o que veem no Instagram ao convite; WhatsApp e Direct são os canais                                 |

Pedras de E2: Evento-4 (mapa não expande), Evento-5 (sem rota), Espaço-3 (mapa não expande), Mapa-2 (sem filtros), Mapa-4 (**GPS desligado usa última localização sem avisar**), Mapa-5 (área pequena), Mapa-6 (sugestões ocupam a tela), Mapa-7 (abre no nível da rua), Mapa minimapa/raio manual.

Pronto quando: rota abre o app de mapas certo em cada modo, há aviso explícito quando a localização é aproximada/antiga, e o filtro ativo na Agenda vale no Mapa.

Restrição: E2.2 só publica link próprio depois que a web estiver no ar (`U8.2`/`U8.4`); até lá o compartilhamento mantém a URL da fonte e diz que é da fonte.

### E3 — Voltar por vínculo (propostas 5 + 6, "Próximo" com gate)

| Tarefa | Entrega                                                                                                                                                                                              | Gate                                                                                 |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| E3.0   | **Seguir espaço** (entidade que já existe no modelo) + seção "Meus espaços"                                                                                                                          | nenhum: dado e tela prontos                                                          |
| E3.1   | **Seguir artista/produtor**                                                                                                                                                                          | exige contrato de dado (§8, D3.1); a heurística não cobriu — testar formato          |
| E3.2   | **Socialização** (amigos, quem vai, chat)                                                                                                                                                            | só depois de E3.0 mostrar retenção; aderência indicativa, 0 menção nas 52 avaliações |
| E3.3   | **Conta/perfil** antes de E3.2: telefone com DDD, editar dados, senha com força visível e opção de ocultar, termos com estado legível, entrada/saída distinguíveis, regras de senha antes de digitar | portar T1 (15 problemas) para o cadastro **novo**; não repetir o legado              |

Pedras de E3: toda a T1 (cadastro e perfil), T1-não-contemplado (login pouco evidente, ícone de entrar = sair, regras de senha só depois de digitar). Seguir e notificações mexem em dado do usuário: **RLS + GRANT + pgTAP na mesma migração** (skill `farol-rls`) e consentimento/deduplicação (`farol-notifications`).

Pronto quando: seguir espaço funciona sem conta (local, como favoritos `[app]`) ou com conta quando houver sync; E3.2 não começa sem número de retenção de E3.0.

### E4 — Testar antes de construir (propostas 7 + 8)

Aqui o plano **não** entrega tela. Entrega o teste que o relatório pede:

1. Teste de interesse de "seguir espaço/artista + receber aviso": medir cliques em "Seguir", opt-in de aviso e retorno em 7 dias.
2. Leitura do dashboard: retenção de quem entrou no Carnaval, uso do mapa e dos filtros.
3. Teste de usabilidade das melhorias de E1/E2 com as mesmas 6 tarefas.

Só com sinal positivo: lembrete/agenda do celular (7) e notificações (8), com padrão desligado, controle por fonte/assunto/frequência e pausa — reviews criticam excesso de aviso, e o Farol não deve repetir o erro do Sympla.

## 5. Correções transversais (entram no PR da tela, sem fase própria)

| Item                                           | Onde aplica                                            |
| ---------------------------------------------- | ------------------------------------------------------ |
| Endereço com `undefined` e vírgulas vazias     | Evento/Espaço (verificar se o dado atual já normaliza) |
| Descrição crua com marcas "[2] [3]"            | Espaço — limpar na normalização, não na tela           |
| "Está fechado" misturando status com avaliação | Espaço (só se o status voltar)                         |
| Nome longo cortado sem expandir                | Espaço e Evento                                        |
| Texto JSX fixo fora do i18n                    | toda tela nova                                         |

## 6. O que não entra neste plano

Campanha, curadoria de conteúdo, redesign de marca, entrevistas com gestores (pesquisa futura), build iOS e publicação em loja (gates de `U8.3`/`U8.4`), e qualquer proposta 6/7/8 antes do teste de E4.

## 7. Medição

- Antes/depois por tarefa: sucesso, tempo e P1 restantes nas 6 tarefas da heurística.
- Produto: buscas sem resultado, uso de filtro por campo, abertura de "Como chegar", favoritos por sessão, retenção 7/30 dias de quem veio do Carnaval.
- Nenhuma métrica de vaidade: instalação não é retenção.

## 8. Riscos e armadilhas

| #    | Risco                                                                                            | Mitigação                                                                 |
| ---- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| D1.3 | Lote, onde comprar e contato não existem no modelo; a proposta 2 fica pela metade                | E1.4 exibe o que existe; campo opcional nasce na curadoria, com RLS/pgTAP |
| D3.1 | Artista/produtor não é entidade no app; seguir artista exige contrato com a instância (ADR-0009) | E3.0 começa por espaço; artista só com contrato de U1/U3                  |
| D0.4 | `farol.md` não está versionado: o plano perde a fonte                                            | versionar em `docs/relatorios/` com status e data                         |
| P1   | Performance de lista/mapa não medida (F0-10/F0-11, ADR-0002/0003 inexistentes)                   | medir antes de E1.2 no Mapa e antes de E2.1; não esconder custo           |
| P2   | Reexecutar a heurística no build errado gera retrabalho                                          | porte obrigatório §3.3, com registro por item                             |
| P3   | Compartilhar sem link público                                                                    | E2.2 declarado condicionado a `U8.2`                                      |
| P4   | Notificações sem consentimento/dedupe                                                            | E4 é gate; skill `farol-notifications`                                    |

## 9. Rastreabilidade

| Proposta (relatório)         | Etapa       | Pedras do relatório absorvidas                      |
| ---------------------------- | ----------- | --------------------------------------------------- |
| 1 Busca e filtros            | E1.1–E1.2   | T3 (6), T5 (10), Início (4), Agenda (3)             |
| 2 Entrada e compra           | E1.4        | Evento (3), Espaço (1)                              |
| 3 Horários, mapa e rotas     | E2.1        | Evento (2), Espaço (1), Mapa (8)                    |
| 4 Compartilhar               | E2.2        | — (heurística não cobriu)                           |
| 5 Seguir artistas/espaços    | E3.0–E3.1   | — (heurística não cobriu)                           |
| 6 Socialização               | E3.2 (gate) | — (heurística não cobriu)                           |
| 7 Agenda/lembretes/favoritos | E4 → depois | favoritos: "não fica claro onde o evento foi parar" |
| 8 Notificações               | E4 → depois | reviews: excesso de aviso                           |
| T1 cadastro e perfil         | E3.3        | T1 (15 problemas)                                   |
