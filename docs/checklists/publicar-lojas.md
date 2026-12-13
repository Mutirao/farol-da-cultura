# Publicar nas lojas (App Store e Google Play) — roteiro

**Status:** Vigente (12/12/2026). Quase tudo aqui exige **conta, identidade e segredos de pessoa**
(Apple ID com 2FA, conta do Google Play, chave de serviço): nenhum agente executa esses passos
(`AGENTS.md`, regras de segurança; `docs/checklists/fase-0-contencao.md`). O repositório já traz a
configuração de build; o que falta é cadastro e conteúdo de loja. Complementa
[`publicar-web.md`](publicar-web.md) e o plano U8.3/U8.4.

## O que já está pronto no repositório

| Item                                | Onde                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identificadores por variante        | `br.com.farol.cultura` (produção), `.preview`, `.dev` em `apps/app/app.config.ts`                                                                                                                                                                                                                            |
| Ícone, ícone adaptativo e monocromo | `apps/app/assets/images/` (extraídos dos mockups do Lab.Público: trocar pelos arquivos oficiais quando existirem)                                                                                                                                                                                            |
| Splash nativo com a marca           | plugin `expo-splash-screen` (fundo creme, logo vertical)                                                                                                                                                                                                                                                     |
| Permissão de localização (iOS)      | plugin `expo-location` com a frase de uso: sem ela o iOS derruba o app ao pedir a posição e a App Store recusa                                                                                                                                                                                               |
| Permissões enxutas (só produção)    | Android: bloqueia armazenamento (leitura/escrita) e sobreposição de tela, que o modelo do Expo declara e o app não usa. iOS: só localização "enquanto em uso"; sem as chaves "sempre" nem de movimento. Sobra a frase de rede local do cliente de desenvolvimento, inofensiva. Conferido com `expo prebuild` |
| Criptografia                        | `ITSAppUsesNonExemptEncryption: false` (só HTTPS do sistema): some a pergunta de exportação a cada envio                                                                                                                                                                                                     |
| Versão e número de build            | `appVersionSource: remote` + `autoIncrement` no perfil `production` (`apps/app/eas.json`)                                                                                                                                                                                                                    |
| Envio                               | perfil `submit.production` em `apps/app/eas.json` (Play: trilha `internal`, rascunho)                                                                                                                                                                                                                        |
| Política de privacidade e termos    | `https://farol.mutirao.org.br/politica-de-privacidade` e `/termo-de-uso` (abertos no Perfil)                                                                                                                                                                                                                 |

## Bloqueios que decidem o prazo (decidir primeiro)

1. **De quem são as contas e a listagem antiga.** O app antigo (Flutter, `br.com.farol.cultura`)
   usa o mesmo identificador do app novo de produção. **Medido em 12/12/2026** no Moto G35: versão
   1.1.7, `versionCode` **29**, instalado pela Play Store (`installerPackageName=com.android.vending`),
   ou seja, a listagem existe. Para publicar o novo como **atualização** dela, a conta que a detém
   precisa autorizar, e o `versionCode` do primeiro envio tem de ser **maior** que o maior já enviado
   (o 29 é só o deste aparelho: confira no Play Console, Versões > Explorador de pacotes). Depois:
   `eas build:version:set -p android --profile production` com 30 ou mais; com `autoIncrement`, o
   primeiro build sai com o número seguinte.
2. **Chave de upload do Android.** O keystore antigo (`agendaCultural.jks`) é público (checklist de
   contenção, item 1). Peça o **reset da chave de upload** no Play Console (Integridade do app) e
   cadastre a chave nova, a que o EAS gera e guarda (`eas credentials -p android`). Nunca reaproveite a
   chave antiga no EAS.
3. **Apple Developer Program.** O EAS responde `No Apple teams found`: ainda não há conta vinculada
   (US$ 99/ano). Conta de **pessoa** sai em horas; de **organização** pede número D-U-N-S e leva dias.
4. **Conta de pessoa no Google Play.** Contas pessoais novas só liberam produção depois de um teste
   fechado com pelo menos 12 testadores por 14 dias seguidos. Conta de organização não tem essa trava.
   Isso muda o calendário: comece o teste fechado cedo. Como o app novo seria **atualização** de uma
   listagem já publicada (bloqueio 1), a trava em geral não se aplica; confirme no Play Console antes
   de montar o grupo de testadores.

## Apple (iOS)

1. Inscreva-se no Apple Developer Program e aceite os contratos no App Store Connect.
2. App Store Connect > Apps > novo app: nome "Farol da Cultura", idioma principal pt-BR, bundle ID
   `br.com.farol.cultura`, SKU à sua escolha, categoria Entretenimento (ou Estilo de vida).
3. No terminal (login com Apple ID e 2FA, só você):

   ```bash
   cd apps/app
   eas credentials -p ios                 # certificado de distribuição e perfil: deixe o EAS criar
   eas build -p ios --profile production  # gera o .ipa assinado
   eas submit -p ios --profile production # envia ao TestFlight
   ```
4. TestFlight: testadores **internos** (até 100, membros da equipe) entram sem revisão; **externos**
   passam pela Beta App Review. Só depois envie para revisão da App Store.
5. Aparelhos de teste fora do TestFlight: `eas device:create` gera o link de registro do iPhone
   (perfil ad hoc, até 100 aparelhos por ano).
6. Material exigido: capturas de tela do iPhone de 6,9" (1320 × 2868) e, como `supportsTablet` está
   ligado, do iPad de 13" (2064 × 2752). **As capturas precisam ser do app nativo** (a web tem outra
   barra de abas): use um simulador num Mac ou um iPhone real. Para a primeira versão, avalie
   `supportsTablet: false` e poupe as capturas do iPad.
7. Revisão: sem login, sem conta, localização opcional. Escreva isso nas "Notas para o revisor".

## Google Play (Android)

1. Conta de desenvolvedor: a listagem antiga já existe na Play (bloqueio 1). Se a conta que a detém é
   de vocês, use-a. Se não, o identificador `br.com.farol.cultura` está ocupado: peça a transferência
   do app ou publique com outro identificador (mudam `app.config.ts`, os links de convite e o
   `assetlinks.json`). Conta nova custa US$ 25, uma vez, com verificação de identidade.
2. Com a listagem existente, **não use "Criar app"**: abra o app atual no Play Console e siga no passo 3.
   "Criar app" ("Farol da Cultura", pt-BR, gratuito, app) só vale numa conta nova, com outro identificador.
3. No terminal:

   ```bash
   cd apps/app
   eas build:version:set -p android --profile production   # 30 ou mais (a listagem antiga está em 29)
   eas build -p android --profile production                # gera o .aab (o EAS guarda o keystore)
   ```
4. **O primeiro envio é manual** (a API da Play não aceita criar a primeira versão): Versões > Testes
   internos > Criar versão > envie o `.aab` baixado do EAS e ative o Play App Signing.
5. Depois, automatize com uma conta de serviço (`serviceAccountKeyPath` em `eas.json`; o arquivo JSON
   é segredo: fora do repositório, ver `.gitignore`) e `eas submit -p android --profile production`.
6. Declarações do Play Console: política de privacidade (URL acima), anúncios (não), acesso ao app
   (sem login), classificação indicativa (questionário IARC), público-alvo (13+), segurança dos dados
   (tabela abaixo).
7. Material exigido: ícone 512 × 512 (`apps/app/public/icon-512.png` serve), imagem de destaque
   1024 × 500 (a fazer), pelo menos 2 capturas de celular (a captura do aparelho Android sai com
   `adb exec-out screencap -p`).

## Privacidade e segurança dos dados (para os formulários das lojas)

Respostas derivadas do comportamento real do app; **o texto final precisa de revisão jurídica
(LGPD)**, tarefa E2.4 do plano de melhorias, que ainda está pendente.

| Dado                                 | Sai do aparelho?                                                       | Vinculado à pessoa? | Uso                     |
| ------------------------------------ | ---------------------------------------------------------------------- | ------------------- | ----------------------- |
| Localização aproximada/precisa       | **Não.** Só calcula distância e ordena no próprio aparelho.            | Não se aplica       | Funcionalidade do app   |
| Favoritos                            | **Não.** Ficam num arquivo local (ou no navegador).                    | Não se aplica       | Funcionalidade do app   |
| Contagens de uso (QR, convite, rota) | Sim, já agregadas por dia e polo, sem identificador de pessoa/aparelho | Não                 | Melhoria da programação |
| Avaliação do evento (nota, tema)     | Sim, anônima e só com consentimento marcado                            | Não                 | Melhoria da programação |
| Busca sem resultado (texto)          | Sim, agregada, sem identificador                                       | Não                 | Melhoria da busca       |

Sem anúncios, sem rastreamento entre apps, sem SDK de terceiros de análise ou de anúncio, sem conta.

## Texto de loja (rascunho em pt-BR, para revisão)

- **Nome:** Farol da Cultura
- **Descrição curta (Play, até 80):** Agenda cultural do Ceará: shows, teatro, exposições e feiras num lugar só.
- **Descrição longa:** Tudo o que acontece num lugar só. Veja o que rola hoje, amanhã e no fim de semana
  perto de você, filtre por categoria, preço, data e distância, salve favoritos, descubra como chegar de
  carro, transporte público, bicicleta ou a pé e chame amigos pelo WhatsApp. A programação vem do Mapa
  Cultural do Ceará, da Secretaria da Cultura do Estado, e é atualizada todos os dias. Sem cadastro e sem
  anúncios.
- **Palavras-chave (iOS, até 100):** agenda,cultura,eventos,Ceará,Fortaleza,shows,teatro,exposição,gratuito
- **Contato de suporte e URL de marketing:** a definir (e-mail e página institucional).

## Links das lojas na web

O link da Google Play é determinístico pelo bundle de produção
(`br.com.farol.cultura`) e o da App Store entra pelo env
`EXPO_PUBLIC_APP_STORE_URL` quando o App Store Connect gerar o ID do app.
Os dois ficam em `apps/app/src/agenda/paginas.ts` e aparecem no rodapé da
versão web e no Perfil do app (`conta.baixarApp`). Quando publicar, atualize
o link da Apple e rode o workflow `imagem-web.yml` para publicar a imagem do
cluster.
