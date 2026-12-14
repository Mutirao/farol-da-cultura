# ADR-0012: Comunicação e escuta pública anônima (Carnaval 2027)

- **Status:** Proposto. Registra em ADR as decisões D1–D4 do ciclo Carnaval 2027, já aprovadas em sessão e implementadas, que até aqui só existiam em `docs/ROADMAP.md` §3 e na migração `20261120000400`.
- **Data:** 2026-12-13 (decisões de alinhamento aprovadas em sessão, 11/2026)
- **Decisores:** _______________________ (confirmação do registro; as decisões D1–D4 já foram aprovadas em sessão)
- **Requisitos:** E1.5, E2.3, E2.5, T1 do ciclo Carnaval; LGPD
- **Referências:** [ADR-0009](0009-ecossistema-institucional.md), [ontologia e fluxo](../ONTOLOGIA-E-FLUXO.md), [`docs/ROADMAP.md`](../ROADMAP.md) §3, [plano de melhorias do app](../plans/2026-12-11-plano-melhorias-app-pesquisa.md), skill `farol-notifications`.

## Contexto

O ADR-0009 fixou que a agenda pública é projeção de registros institucionais
confirmados e que o Supabase não mantém catálogo concorrente. O ciclo
operacional do Carnaval 2027 (SeCult Fortaleza) pediu duas coisas que, feitas
sem cuidado, violariam exatamente isso:

1. **Comunicar alteração, cancelamento e transporte** mais rápido do que a
   janela de sincronização da fonte oficial — a tentação óbvia seria editar
   `public.eventos` à mão.
2. **Medir uso e satisfação** para o relatório de gestão — a tentação óbvia
   seria pedir login e guardar dado pessoal.

A implementação de 20/11/2026 (`20261120000400_carnaval_interacoes_e_avisos.sql`,
`apps/app/src/agenda/interacoes.ts`, `apps/painel/src/carnaval/`) resolveu as
duas sem violar o ADR-0009, mas essa fronteira nunca foi registrada como
decisão: hoje ela só é visível lendo o SQL.

## Decisão

**D1. Camada de avisos, não edição da agenda.** `public.avisos_publicos` é uma
camada enxuta de comunicados oficiais (`geral`, `alteracao`, `cancelamento`,
`transporte`), opcionalmente ligada a um evento ou a um polo, com expiração.
Nenhuma função desta camada escreve em `public.eventos`, `eventos_datas` ou
`espacos`: Mapas Culturais continua sendo a referência da agenda. Publicar e
encerrar aviso exige curador ativo (`current_curator()`); leitura é pública e
limitada aos avisos ativos e não expirados, por RLS.

**D2. Sem login e sem PII na escuta.** Avaliação de evento, busca sem resultado
e contadores de uso (QR, convite, rota) são gravados de forma **anônima e já
agregada**, em `private.avaliacoes_eventos`, `private.buscas_sem_resultado` e
`private.uso_agregado` — schema privado, sem leitura pelo cliente, alimentado
só por RPC com a chave pública. Nenhum identificador de pessoa, aparelho ou
sessão é persistido.

**D3. Consentimento e janela da avaliação.** A avaliação só é aceita com
consentimento explícito e depois do início do evento; nota fora de 1–5 é
recusada. O app não envia nada sem o gesto do usuário.

**D4. A limitação é dita, não contornada.** Quando a informação oficial estiver
desatualizada em relação à realidade do evento, a resposta é **um aviso** e a
exibição honesta de quando a agenda foi sincronizada
(`agenda_atualizada_em()`), não uma edição paralela. O usuário vê a limitação
em vez de ver um dado inventado.

## Consequências

- A comunicação de urgência deixa de depender da janela de sincronização sem
  criar um segundo catálogo — o ADR-0009 continua íntegro.
- O relatório de gestão do Carnaval trabalha com dado agregado: não é possível
  responder perguntas por pessoa, por aparelho ou por recorrência de uso. Isso
  é a finalidade, não uma limitação a corrigir depois.
- Um aviso errado é visível ao público imediatamente: encerrar é operação de
  curador (`encerrar_aviso_publico`), e fica no histórico.
- Avisos não são notificação: push continua sob a skill `farol-notifications`
  (consentimento e deduplicação) e não é autorizado por este ADR.
- Como nada é identificado, não há pedido de exclusão a atender nem base de
  dados pessoais a proteger — o custo é não poder reabrir a decisão
  retroativamente: dado anônimo não vira identificado depois.

## Alternativas consideradas

- **Editar a agenda à mão no Carnaval:** não escolhida — cria camada manual
  paralela e contraria o ADR-0009; foi a limitação explicitada na decisão D2 do
  alinhamento.
- **Login obrigatório para avaliar:** não escolhida — barreira no evento,
  resposta enviesada e passivo de LGPD sem ganho para a decisão de gestão.
- **Telemetria de produto de terceiros no app:** não escolhida — enviaria
  dado de uso para fora, sem necessidade: contadores agregados no próprio
  Supabase respondem as perguntas do relatório.
- **Guardar o identificador anônimo "só para deduplicar":** não escolhida —
  deduplicação por identificador reintroduz rastreamento; a defesa contra
  repetição fica no lado do cliente e nos limites da RPC.

## Limites de autorização

Este ADR **não** autoriza push, coleta de dado pessoal, identificação de
usuário, mecânica de estímulo/premiação (E2.4, que depende de parecer jurídico
da SeCult) nem exportação de dado bruto de uso. Também não altera o fluxo
institucional do ADR-0009.
