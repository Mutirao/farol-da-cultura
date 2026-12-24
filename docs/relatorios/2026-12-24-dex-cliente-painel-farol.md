# Cliente `painel-farol` no Dex: proposta para revisão

> **Status:** Vigente. Proposta de 24/12/2026, tarefa T4 do plano "Farol no kit soberano" ([ADR-0015](../adr/0015-farol-no-kit-soberano.md)). **Nada foi aplicado**: nem no gitops, nem no Dex, nem no Supabase hospedado. O caminho foi escolhido na [sondagem T4a](2026-12-24-sondagem-login-kit.md).

## Como o login funciona

O painel manda a pessoa ao Supabase Auth, que a manda ao Dex. O Dex devolve a pessoa **ao Supabase**, e o Supabase a devolve ao painel. Por isso há duas listas de endereços:

| Onde                      | Endereço                                     |
| ------------------------- | -------------------------------------------- |
| Dex, `redirectURIs`       | `https://<ref>.supabase.co/auth/v1/callback` |
| Supabase, "Redirect URLs" | `https://painel.farol.app.br/**`             |

## 1. Dex (`clusters/production/applications/dex/values.yaml`)

Em `config.staticClients`:

```yaml
# Painel de curadoria do Farol. Quem fala com o Dex é o Supabase Auth do Farol.
- id: painel-farol
  name: "Painel do Farol"
  secretEnv: "PAINEL_FAROL_CLIENT_SECRET"
  redirectURIs:
    # <ref> é o identificador do projeto Supabase do Farol. O Dex compara o texto inteiro.
    - "https://<ref>.supabase.co/auth/v1/callback"
    # Prevista no plano, mas o caminho escolhido não a usa. Pode sair.
    - "https://painel.farol.app.br/"
```

Em `envVars`:

```yaml
- name: PAINEL_FAROL_CLIENT_SECRET
  valueFrom:
    secretKeyRef:
      name: dex-oidc-secrets
      key: painel-farol-client-secret
```

O valor de `painel-farol-client-secret` é gerado por uma pessoa e guardado em dois lugares: no Secret `dex-oidc-secrets` e no provedor do Supabase. Ele nunca entra no painel nem no repositório.

O clone local do gitops está atrás do remoto e ainda mostra o issuer `auth.caicara.dev`. Atualize-o antes de editar.

## 2. Supabase hospedado

1. **Aplicar a migração `20261224000200_curador_por_oidc.sql` antes de cadastrar o provedor.** Ela recusa conta com e-mail não verificado ou diferente do e-mail da curadora.
2. Em Auth Providers, criar um provedor OIDC customizado:
   - identificador `custom:conta-rede` (o painel e o gatilho dependem deste nome exato);
   - issuer `https://id.soberania.digital`, sem barra no fim;
   - client ID `painel-farol` e o segredo do passo 1;
   - escopos `openid email profile`;
   - `authorization_params: {"connector_id": "supabase"}`, para ir direto à Conta da Rede (não testado contra o Dex de produção).
3. Incluir `https://painel.farol.app.br/**` em "Redirect URLs".
4. Conferir se "Confirm email" está ligado (abaixo).

O `supabase/config.toml` tem um bloco `[auth.external."custom:conta-rede"]` desligado, com id, segredo e URL vindos de `env(...)`. Ele só documenta os três valores e alimenta o e2e: o CLI 3.1.0 aceita o bloco, mas **não cadastra** provedor `custom:`. O cadastro é pelo painel do Supabase ou pela API de administração.

### "Confirm email"

O `config.toml` local continua com `enable_confirmations = false`. O e2e passa com a opção ligada e desligada, tanto pela Conta da Rede quanto pelo login por código.

No projeto hospedado, a recomendação é deixar a opção **ligada**. O gatilho protege só a entrada pela Conta da Rede. Com a opção desligada, alguém ainda pode se cadastrar por e-mail e senha usando o endereço de uma curadora que não tem conta no Auth. Se depois ela for provisionada, o vínculo cai na conta dessa pessoa. Isso já existia antes desta tarefa, foi lido no código e não foi testado.

## 3. Painel

O botão só aparece se o build tiver `VITE_LOGIN_CONTA_REDE=true`. Hoje `deploy/Dockerfile` e `.github/workflows/imagem-web.yml` não repassam essa variável, então **a imagem de produção sai sem o botão**. Ligar exige acrescentar o `ARG` nos dois arquivos, depois dos passos 1 e 2.

## Voltar atrás

- Esconder o botão: gerar o build sem a variável. O login por código não depende de nada disto.
- Desligar o acesso: desativar o provedor `custom:conta-rede` no Supabase.
- Remover o gatilho só depois de desativar o provedor: `drop function private.validar_identidade_conta_rede() cascade;`

## Testar localmente

```sh
node scripts/e2e/painel-login-kit.ts
```

Sobe uma pilha Supabase isolada e um Dex de teste, roda os casos e derruba tudo. Precisa de Docker e `openssl`.

## Limites

- **Curadora nova:** entrar pela Conta da Rede não dá permissão a ninguém. Quem está em `public.users` mas ainda não foi vinculada é recusada. O `scripts/provisionar-curador.ts` só aceita banco local, então falta um caminho para fazer esse vínculo em produção.
- **Troca de e-mail:** se a curadora mudar o e-mail na Conta da Rede, a entrada por ela é recusada até o cadastro em `public.users` ser atualizado. O código por e-mail continua valendo.
- **Conectores do Dex:** GitHub e Decidim também podem declarar um e-mail como verificado, e o Supabase não distingue de qual conector ele veio. O `connector_id` escolhe a tela, mas não é uma barreira.
