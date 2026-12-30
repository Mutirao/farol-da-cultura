# S0.8 — hospedagem estática única (painel + app web)

Uma imagem (`deploy/Dockerfile`) serve o painel administrativo
(`apps/painel`, build Vite) e o export web do aplicativo público
(`apps/app`, Expo Router `output: "single"`, ver nota em
`apps/app/app.config.ts`) por nginx não privilegiado, distinguindo os dois
por `Host` (`deploy/nginx.conf`): **produção no k3s é `farol.app.br` (app) e
`painel.farol.app.br` (painel)**; os hosts `painel.farol.local` e
`app.farol.local` continuam válidos para verificação local e para as probes.
Host desconhecido recebe 404.

## Produção no cluster (2026-12-12)

O build da imagem aplica a og:image absoluta ao `index.html` (regra de
`scripts/web/aplicar-index.ts`, com `EXPO_PUBLIC_WEB_URL` já fixada em
`https://farol.app.br`), igual ao caminho do EAS Hosting.

1. **CI:** `.github/workflows/imagem-web.yml` constrói e publica
   `ghcr.io/mutirao/farol-web:<sha do commit>` a cada push em `main` que
   tocar app/painel/packages/deploy, com varredura de segredo no bundle.
   As variáveis `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_TURNSTILE_SITEKEY`
   são **variáveis de repositório** (chave publishable e sitekey do Turnstile são
   públicas por natureza; nunca segredo).
   `EXPO_PUBLIC_WEB_URL` é fixada em `https://farol.app.br` no build. O job
   `build-rede` publica `ghcr.io/mutirao/farol-web-rede:<sha do commit>`, a
   agenda da Rede servida em `agenda.soberania.digital` (`EXPO_PUBLIC_ORG=rede`).
2. **GitOps:** `lpirola/gitops-caicara-dev`, branch `farol-web`:
   `clusters/production/applications/farol-web` aplica este `deploy/k8s/`
   no namespace `farol` com a tag do último build (atualize o `newTag`), e o
   Cloudflare Tunnel recebe as entradas `farol.app.br` e
   `painel.farol.app.br` → traefik. DNS (Cloudflare): `farol.app.br` e
   `painel.farol.app.br` apontando para o CNAME do túnel.
3. **Lojas:** os links da Google Play e da App Store ficam em
   `apps/app/src/agenda/paginas.ts` e aparecem no rodapé da web e no Perfil
   (`URL_GOOGLE_PLAY` é determinística pelo bundle; a App Store entra pelo
   env `EXPO_PUBLIC_APP_STORE_URL` quando a listagem existir).

Direção (decisão de 16-17/11/2026, `docs/PLANO-UNIFICADO-2026-11-16.md` e
`docs/adr/0009-ecossistema-institucional.md`): Kubernetes/Skaffold para
painel e workers, Supabase hospedado fora do cluster — nunca self-hosted no
cluster. Este diretório implementa o modelo concreto de hospedagem web
(painel + app); o worker de coleta não está aqui (ver "Relação com
`infra/k8s/`" abaixo).

**Publicação pública imediata.** Enquanto domínio e TLS deste modelo não saem (gate humano), o mesmo
export web pode ir ao EAS Hosting com `pnpm web:publicar`, que valida o ambiente público, o Supabase
hospedado e o bundle antes de enviar; ver
[`docs/checklists/publicar-web.md`](../docs/checklists/publicar-web.md). `pnpm web:publicar
--so-exportar` gera o `apps/app/dist` para quem prefere esta imagem.

A etapa S0.8 validou o build, a execução local da imagem e os manifests.
A [prévia interna](#prévia-interna-no-k3s) é uma verificação posterior e
não equivale a um deploy de produção.

## Build

Build args públicos — nunca chave secreta/`service_role` (ver
`AGENTS.md`):

```bash
docker build -f deploy/Dockerfile -t farol-web:local \
  --build-arg VITE_SUPABASE_URL=http://127.0.0.1:54321 \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_exemplo_sintetico \
  --build-arg EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
  --build-arg EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_exemplo_sintetico \
  .
```

Sem os build args, o painel mostra "não configurado" (sem chamada de rede,
ver `apps/painel/src/supabaseClient.ts`) e o app mostra
`agenda.semConfiguracao` — a imagem ainda constrói e serve, só sem dados.
Para uma instância real, use a `PUBLISHABLE_KEY` de `pnpm supabase status
-o json` (local) ou a chave publicável do projeto hospedado.

## Rodar local e verificar

```bash
docker run -d --rm --name farol-web -p 8080:8080 farol-web:local
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: painel.farol.local' http://127.0.0.1:8080/
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: painel.farol.local' http://127.0.0.1:8080/alguma/rota/profunda
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: app.farol.local' http://127.0.0.1:8080/
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: app.farol.local' http://127.0.0.1:8080/evento/1
docker stop farol-web
```

Os quatro devem responder `200` (fallback de SPA cobre a rota profunda nos
dois hosts). Um `Host` desconhecido responde `404`.

## `deploy/k8s/`

`Deployment` (não-root — a imagem base já roda como uid 101 —,
`readOnlyRootFilesystem: true` com `emptyDir` em `/tmp` e
`/var/cache/nginx`, sem `allowPrivilegeEscalation`, capabilities zeradas,
probes com `Host: painel.farol.local` explícito — sem isso cairiam no bloco
`default_server` e dariam 404 —, `resources` de requisição/limite), `Service`
(ClusterIP, porta 80 → `8080`) e `Ingress` com os hosts placeholder
`painel.farol.local`/`app.farol.local` apontando para o mesmo `Service`,
tudo via `kustomization.yaml`. `ingressClassName` fica sem valor fixo
(depende do controller do cluster — ex.: `nginx` num `kind` com o addon
`ingress-nginx`); ajuste por ambiente.

```bash
kubectl kustomize deploy/k8s | kubectl apply --dry-run=client -f -
# ou, com o skaffold já configurado na raiz:
skaffold render
```

Nenhum dos dois comandos cria cluster, faz deploy real ou dá push de
imagem.

## Prévia interna no k3s

Verificada em 19/11/2026 no contexto `default`: `Deployment/farol-web`
disponível (1/1) e `Service/farol-web` ClusterIP em `farol-unificado-dev`,
a partir de `27a238f`. A imagem `farol-web:27a238fba77a` foi importada no
nó `blessed`; o pod está fixado nesse nó com `imagePullPolicy: Never`.
Ainda não há imagem em registry para distribuição entre nós.

A prévia não tem Ingress, CronJobs nem credenciais. Foi compilada sem
configuração Supabase; prova a hospedagem, não o login, a curadoria ou a
agenda hospedada. O namespace legado `farol` não recebeu alterações.

```bash
kubectl --context default -n farol-unificado-dev port-forward svc/farol-web 18480:80
# Em outro terminal:
curl -f -H 'Host: painel.farol.local' http://127.0.0.1:18480/eventos/123
curl -f -H 'Host: app.farol.local' http://127.0.0.1:18480/evento/1
```

No smoke, os dois hosts responderam 200 na raiz, em rota profunda e no
bundle JS. Um host desconhecido respondeu 404.

## Relação com `infra/k8s/` (spike anterior)

`infra/k8s/` + a versão anterior do `skaffold.yaml` (commits
`4603847`/`cb0d9aa`) eram um spike explicitamente fora do plano numerado
(ver `infra/k8s/README.md`, primeira linha: "fora do plano numerado") que
buildava `apps/painel/Dockerfile` (só o painel, sozinho) e
`workers/coleta/Dockerfile` (CronJob) para `ghcr.io/mutirao/...` e os
namespaces `farol-unificado{,-dev}`. A própria nota de arquitetura de
16-17/11 (`docs/PLANO-UNIFICADO-2026-11-16.md`, linha sobre U8.4) registra
que "o modelo concreto do painel... ainda não está implementado... definir
os dois juntos, sem um segundo modelo só para o web" — este diretório é essa
definição conjunta (S0.8).

O `skaffold.yaml` da raiz foi reescrito para apontar só para
`deploy/Dockerfile`/`deploy/k8s` (um artefato, servindo os dois hosts). Os
arquivos do spike (`apps/painel/Dockerfile`, `apps/painel/nginx.conf`,
`workers/coleta/Dockerfile`, `infra/k8s/**`) **não foram apagados** (fora do
SCOPE deste nó) e continuam válidos como referência, mas não são mais
referenciados pelo `skaffold.yaml` da raiz. Em particular, **a hospedagem do
worker de coleta (`workers/coleta/Dockerfile`, CronJob em
`infra/k8s/*/coleta-cronjob.yaml`) ficou fora deste `skaffold.yaml`** — fica
pendente decidir se ela volta a um `skaffold.yaml` unificado (múltiplos
artifacts) numa etapa futura, ou se o worker de coleta ganha seu próprio
arquivo de configuração.

## Função de borda no base

A função `instancias-oficiais` roda no `edge-runtime` do serviço Supabase do Coolify que serve o
`base.mutirao.org.br` ([ADR-0016](../docs/adr/0016-farol-no-base-mutirao.md)). Não há `supabase functions
deploy` para ele: a função fica numa pasta em `volumes/functions/` do serviço, e o runtime só enxerga essa
pasta. Por isso o código de `workers/coleta/src` que ela importa vai junto, em `coleta/`.

```bash
scripts/funcoes/publicar-base.sh             # monta a pasta, roda o deno check e empacota; não envia nada
scripts/funcoes/publicar-base.sh --aplicar   # o mesmo e, depois, envia e troca a pasta no servidor (humano)
```

- A montagem copia `supabase/functions/instancias-oficiais` e `workers/coleta/src/*.ts` (sem testes,
  `importar.ts` e `confirmar.ts`), troca `../../../workers/coleta/src/` por `./coleta/` e roda
  `deno check --config deno.json index.ts`. Sem `--saida <pasta>`, monta numa pasta temporária.
- `--aplicar` usa `ssh`/`scp` com `BatchMode` para `ubuntu@167.114.100.53` (`BASE_SSH`) e `sudo -n` no
  servidor. A pasta anterior fica ao lado, em `instancias-oficiais.antes-<data>`; para voltar, troque as
  pastas de novo.
- Nenhum workflow publica a função: mudou `supabase/functions/instancias-oficiais` ou um dos arquivos de
  `workers/coleta/src` que ela usa (`catalogo`, `contratoInstancias`, `fusos`, `instancias`, `mapaCultural`,
  `procedencia`), rode o script com `--aplicar` depois do merge. Painel e função publicam juntos.
- O `edge-runtime` lê a pasta ao criar cada worker da função. Se a resposta continuar a antiga, reinicie o
  contêiner `supabase-edge-functions` pelo Coolify.
- Conferir depois: `POST` sem token responde 401 e com a chave anon responde 403 `curador_necessario`.

## Pendências/gates humanos (não resolvidos aqui)

- Registro de imagem e push real (`docker login` num registry, tag
  versionada) — gate humano de credencial, igual ao spike anterior.
- DNS/TLS reais para os hosts de produção (os `*.farol.local` aqui são só
  placeholder para `kind`/teste local).
- Classe de Ingress e configuração pública do Supabase hospedado para o
  build operacional; confirmar schema, autenticação e rollout antes da
  exposição pública.
- Reconciliar o worker de coleta num `skaffold.yaml` único, se for essa a
  direção (ver seção anterior).
