# Painel — curadoria mínima (S0.4)

Painel operacional: login de curador, lista/detalhe dos eventos coletados,
aprovação e rejeição individual ou em lote, exportação mínima e consulta da
agenda por instância oficial.
Supera a prova de composição U0.3 (histórico em
[relatório U0.3](../../docs/relatorios/unificacao-painel-compatibilidade.md)).
D6 revisada pelo usuário em 2026-11-16; ver [ADR-0008](../../docs/adr/0008-plataforma-unificada.md)
e [ADR-0009](../../docs/adr/0009-ecossistema-institucional.md).

**Curadoria nunca publica direto na agenda.** Aprovar não envia nem publica;
exportar não comprova incorporação. A atualização da agenda pública só lê
eventos já disponíveis na API institucional.

## Instâncias oficiais

Em **Operação → Instâncias oficiais**, o **Mapa Cultural do Ceará** já vem
configurado no servidor. **Buscar eventos** consulta a API do dia atual até
62 dias à frente (fuso de Fortaleza), mostra contagens e até 50 eventos em
ordem de início, sem gravar nada. A lista de fontes de coleta é outro recurso.

**Sincronizar agenda** pede confirmação e atualiza a agenda pública do Farol
no período consultado; não escreve no Mapas nem na fila de curadoria. O servidor
refaz a busca e recusa o lote se o conteúdo mudou desde a prévia ou se há dados
inválidos, repetidos, fora do período ou nenhuma ocorrência. O importador mantém
a proteção contra remoções em massa. Se outra execução gravar enquanto a fonte
é consultada, o painel pede uma nova busca. O resultado mostra o que foi gravado.

Para a consulta local no Supabase já iniciado, na raiz do repositório:
`pnpm supabase functions serve instancias-oficiais`. Mantenha esse processo aberto;
não é necessário resetar o banco. A função exige curador ativo. A consulta não
precisa de permissão de escrita; **a opção de sincronizar fica desligada por
padrão**. Use `FAROL_SYNC_MANUAL=true` na configuração da função somente em um
ambiente autorizado para atualizar a agenda e com a migração de versionamento
aplicada. Em ambiente hospedado a função precisa estar publicada separadamente
da SPA. Veja os limites e o agendamento em
[@farol/coleta](../../workers/coleta/README.md).

O piloto não permite cadastrar URLs pelo navegador. Para adicionar outra
instância, primeiro valide a origem, o fuso, a identidade da base e o recorte
que pode ser sincronizado. Nenhum agendamento novo é ativado por essa tela.

## Como rodar localmente

Pré-requisitos: Node 26.10.0, pnpm 12.18.0 (`export PATH=...` conforme
`AGENTS.md`), Supabase local rodando (`pnpm supabase start`, Docker).

```bash
pnpm install --frozen-lockfile --strict-peer-dependencies

# chaves do stack local (nunca a service_role aqui: VITE_* é sempre público)
pnpm supabase status -o json   # copie API_URL e PUBLISHABLE_KEY

VITE_SUPABASE_URL=http://127.0.0.1:54321 \
VITE_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY de supabase status> \
pnpm --filter @farol/painel dev        # http://127.0.0.1:5173

# ou build + preview (bundle de produção, mesmo fluxo da verificação E2E)
VITE_SUPABASE_URL=http://127.0.0.1:54321 \
VITE_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY> \
pnpm --filter @farol/painel build
pnpm --filter @farol/painel preview    # http://127.0.0.1:4173
```

`VITE_TURNSTILE_SITEKEY` é a sitekey (pública) do widget Turnstile
`conta-da-rede`, lida no build. Sem ela o painel usa a sitekey de teste da
Cloudflare `1x00000000000000000000AA` (sempre passa; em dev avisa no console),
que serve contra o Supabase local, mas o Auth de produção recusa. No deploy ela vem
de `vars.VITE_TURNSTILE_SITEKEY` (`.github/workflows/imagem-web.yml` →
`deploy/Dockerfile`).

Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY`, a SPA mostra só um
aviso ("não configurado"), sem nenhuma chamada de rede — não há mais a prova
de composição `ready` do U0.3.

```bash
pnpm --filter @farol/painel typecheck
pnpm --filter @farol/painel build
pnpm --filter @farol/painel test        # vitest (unitários; não precisa do Supabase local)
```

## Como logar localmente

Com o Supabase local iniciado, use `pnpm painel:local` na raiz para
provisionar o curador de desenvolvimento, carregar exemplos e ver o telefone e
o código de login local. Veja o [roteiro do ambiente de demonstração](../../scripts/dev/README.md).
Não aponte esse roteiro para uma base com dados reais.

O curador entra com a **conta da Rede**, a mesma de `rede.soberania.digital`, por
código no telefone. A tela pede o celular com DDD, converte para `+55…` e chama
`signInWithOtp({ phone, options: { shouldCreateUser: false, captchaToken } })`
("Enviar código" ou "Reenviar código"). Só depois de um segundo clique
("Confirmar código") chama `verifyOtp({ phone, token, type: "sms" })`, que não
leva captcha. Em produção, quem entrega o código é
o gancho de envio da Rede (hoje, pelo WhatsApp).

Ter conta da Rede não torna ninguém curador. `checkAuth` exige
`current_curator()` não nulo (vínculo em `private.curator_identities` com
`public.users.role = 'curator'` e `is_active = true`; ver
`20261117000200_curadoria_acesso.sql`), não só uma sessão válida: curador
desativado perde acesso mesmo com JWT ainda vigente. Para as outras contas da
Rede, o banco não mostra nem aceita nada
(`supabase/tests/025_conta_compartilhada.sql`).

O painel não cria conta, mas o cadastro do Auth é aberto. Por isso
`scripts/provisionar-curador.ts` só vincula conta com telefone (ou e-mail)
confirmado, e nunca cria uma:

```bash
node scripts/provisionar-curador.ts --telefone +5585900000001 --email curador@exemplo.org --dry-run
```

Localmente, os números de `[auth.sms.test_otp]` em `supabase/config.toml` aceitam
sempre o código `123456`, sem envio de SMS; os outros dão erro no envio. O
`pnpm painel:local` cria a conta `+5585900000001` e o vínculo dela. Se o seu
Supabase local já estava de pé antes dessa configuração, reinicie-o
(`pnpm supabase stop && pnpm supabase start`).

O Auth exige CAPTCHA (Cloudflare Turnstile) no pedido de código; sem token
responde `400 captcha_failed`. A tela renderiza o widget (script
`challenges.cloudflare.com/turnstile/v0/api.js`, render explícito, sem pacote
npm), deixa "Enviar código" desabilitado até a Cloudflare liberar e renova o
widget depois de cada pedido, com sucesso ou erro: o token é de uso único. Se o
widget não carrega, a tela avisa. Localmente, `[auth.captcha]` em
`supabase/config.toml` usa o secret de teste da Cloudflare, que aceita o token da
sitekey de teste. Se houver Content-Security-Policy no host do painel, ela tem que
liberar `https://challenges.cloudflare.com` em `script-src` e `frame-src` (hoje
`deploy/nginx.conf` não define CSP).

O e2e `node scripts/e2e/painel-login-kit.ts` (na raiz, com Docker) sobe uma pilha
isolada e cobre o login, o provisionamento e as recusas.

## Recursos

- **Curadoria / Operação**: menu agrupado no layout padrão do React-admin.
  Além de eventos, **espaços**, **fontes de eventos**, **execuções de jobs** e
  **exportações** têm lista e detalhe somente leitura, sem criar/editar/excluir.
  Exportações consultam somente os metadados autorizados pelo GRANT de coluna;
  `csv_content_base64` nunca é solicitado.
- **Lista de eventos**: filtros por curadoria, fonte, título (busca sem distinguir
  maiúsculas/minúsculas) e intervalo de início, incluindo os dias escolhidos no
  fuso `America/Fortaleza`. Ordenação inicial por início crescente, com ID como
  desempate também nas demais ordenações; 50 itens por página, opções 25/50/100.
  Filtros, ordenação e página permanecem na URL. HTML coletado é exibido como
  texto, sem renderizar a marcação da fonte.
- **Mensagens pt-BR**: centralizadas em `src/mensagens.ts`, sem importar o pacote
  mobile `@farol/i18n`.

- **Eventos coletados** (`public.events`, lista e detalhe): só as colunas que
  a RLS de `20261117000200_curadoria_acesso.sql` libera para `authenticated`
  com curador ativo (ninguém mais vê nenhuma linha).
- **Aprovar / Rejeitar**: chama `curar_evento(p_event_id, p_version, p_status)`
  (`20261117000700_curadoria_minima.sql`). Sempre envia a `version` lida pelo
  painel; a RPC recusa (`23505`) se divergir da versão atual do evento.
  Não altera `export_*`, `space_match_*` nem `mapas_import_*` e nunca escreve
  na agenda pública.
- **Aprovar / Rejeitar selecionados**: a seleção vale para a página atual e é
  limpa ao mudar de página, filtros ou ordenação. O painel confirma com o
  curador e envia os IDs e versões à RPC `curar_eventos`, que informa quantos
  eventos foram alterados, estavam em conflito ou não foram encontrados.
- **Vínculo institucional** (coluna na lista e estado no detalhe, quando existe): lê
  `public.vinculos_institucionais` (contrato do S0.2) por `event_id`; evento
  sem linha aparece como "Sem vínculo institucional" na lista. O formulário por
  evento saiu do painel; os vínculos existentes e as RPCs de registro e
  confirmação não foram alterados.
- **Exportar aprovados (CSV/JSON mínimo)**: botão na lista, busca
  `curation_status=approved` direto (independe da paginação/filtro atual da
  tela) e gera o arquivo no navegador. Rotulado como exportação mínima — não
  é o CSV compatível com o Mapas Culturais (isso é trabalho do U4).

## Limites conhecidos

- Mensagens próprias do painel são pt-BR (sem `@farol/i18n`, por regra do
  projeto); textos de infraestrutura do próprio React-admin (paginação,
  "Please login to continue" antes do primeiro login) continuam em inglês —
  não foi feita localização completa do framework.
- Sem papéis/permissões diferenciadas entre curadores e sem edição de outros
  campos do evento. Paginação usa o componente padrão do React-admin.
- `useVinculo`/`useVinculos` buscam o vínculo institucional fora do data
  provider (consulta direta via `@supabase/supabase-js`); atualizam na
  aprovação/registro desta sessão, mas não há realtime entre abas.
