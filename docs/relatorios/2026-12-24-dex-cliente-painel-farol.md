# Cliente `painel-farol` no Dex: proposta para revisão

> **Status:** Histórico. **O caminho OIDC foi aposentado em 29/12/2026** pela decisão D1 do [plano de migração para o base.mutirao.org.br](../plans/2026-12-29-farol-no-base-mutirao.md). O Farol passa a usar o mesmo Supabase da Conta da Rede, então o curador entra no painel com a própria conta, por código SMS, sem o salto pelo Dex. Não crie o cliente `painel-farol` nem o provedor `custom:conta-rede`.
>
> **Não use mais o "Provisionar uma curadora em produção" abaixo**: ele cria uma conta paralela. O `scripts/provisionar-curador.ts` agora só vincula uma Conta da Rede que já existe e está confirmada, e funciona contra o base por túnel SSH (ver o cabeçalho do script). A recusa a contas não confirmadas continua. A recusa a contas pré-cadastradas com senha saiu do script, porque no Auth compartilhado toda conta é pré-cadastrada: ela depende de o Auth recusar entrada por senha.
>
> O texto abaixo fica como registro. Proposta de 24/12/2026, tarefa T4 do plano "Farol no kit soberano" ([ADR-0015](../adr/0015-farol-no-kit-soberano.md)). **Nada foi aplicado**: nem no gitops, nem no Dex, nem no Supabase hospedado. O caminho foi escolhido na [sondagem T4a](2026-12-24-sondagem-login-kit.md).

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

No projeto hospedado, a recomendação é deixar a opção **ligada**, mas ela não basta para proteger uma curadora nova.

**O que ela protege:** quem se cadastra com o e-mail de outra pessoa não entra enquanto o e-mail não for confirmado. Pela Conta da Rede, o próprio Auth também recusa e-mail não verificado, antes do gatilho.

**O que ela não protege:** a conta de quem se cadastrou antes, com senha, usando o e-mail de uma futura curadora. Essa conta continua no Auth. Se a dona do e-mail abrir o link que recebeu, a conta fica confirmada e a senha da outra pessoa passa a valer. Com a opção desligada é pior: o Auth marca a conta como confirmada na hora e já entrega uma sessão. Por isso "e-mail confirmado" não prova que a conta é da curadora.

**O cadastro com senha está aberto?** No `config.toml` local, sim: `enable_signup = true` e `[auth.email] enabled = true`. O e2e se cadastra por essa via. O painel não usa cadastro nem senha: o código é pedido com `shouldCreateUser: false`. Mas a chave pública do painel basta para chamar `/auth/v1/signup` direto. No projeto hospedado, a opção "Allow new users to sign up" não foi consultada. Desligá-la fecharia essa via, mas não testamos o efeito sobre a Conta da Rede.

**O que fecha o caso é o provisionamento.** O `scripts/provisionar-curador.ts` só vincula a curadora a uma conta criada por ele mesmo e com e-mail confirmado. Ele reconhece a conta por `app_metadata.proveniencia`, que só a chave `service_role` grava. Qualquer outra conta com o mesmo e-mail é recusada, com o id dela na mensagem, e nada é vinculado. O script não apaga a conta sozinho, porque ela pode ser legítima, como a de quem já entrou pela Conta da Rede. Uma pessoa confere, remove e roda de novo.

O vínculo não é criado por gatilho nem por função do banco, então não há migração para isso. Um `insert` manual em `private.curator_identities` não passa por essa conferência: em produção, use o passo abaixo.

### Provisionar uma curadora em produção

O script recusa banco e Auth remotos. Até existir um caminho automatizado, uma pessoa com acesso ao projeto faz o mesmo à mão. O SQL abaixo foi testado só em pilha local.

1. Conferir que a pessoa está em `public.users`, ativa e com papel `curator`.
2. Criar a conta pela API de administração, em um terminal confiável, com a `service_role` fora do histórico e do repositório: `POST https://<ref>.supabase.co/auth/v1/admin/users`, com o corpo

   ```json
   {
     "email": "<e-mail>",
     "email_confirm": true,
     "app_metadata": { "proveniencia": "provisionamento-legado" }
   }
   ```

3. Se a resposta disser que o e-mail já existe, **parar**. Não vincular a conta existente nem gravar `proveniencia` nela. Conferir de quem ela é, removê-la em Authentication > Users e voltar ao passo 2.
4. Com o `id` devolvido no passo 2, rodar no SQL Editor:

   ```sql
   insert into private.curator_identities (auth_user_id, user_id)
   select a.id, u.id
   from auth.users a
   join public.users u on lower(trim(u.email)) = lower(trim(a.email))
   where a.id = '<id do passo 2>'
     and a.email_confirmed_at is not null
     and a.raw_app_meta_data ->> 'proveniencia' = 'provisionamento-legado'
     and u.is_active
     and u.role = 'curator'
   returning auth_user_id, user_id;
   ```

   Tem de voltar exatamente uma linha. Se não voltar nenhuma, não forçar: rever os passos 1 a 3.
5. Pedir que ela entre, pela Conta da Rede ou por código.

## 3. Painel

O botão só aparece se o build tiver `VITE_LOGIN_CONTA_REDE=true`. O `deploy/Dockerfile` e o `.github/workflows/imagem-web.yml` repassam a variável; no workflow ela vem da variável de repositório `VITE_LOGIN_CONTA_REDE`, que não existe hoje, então **a imagem de produção sai sem o botão**. Ligar é criar essa variável com o valor `true`, depois dos passos 1 e 2.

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

- **Curadora nova:** entrar pela Conta da Rede não dá permissão a ninguém. Quem está em `public.users` mas ainda não foi vinculada é recusada. O `scripts/provisionar-curador.ts` só aceita banco local. Em produção o vínculo é manual, pelo passo acima.
- **Vínculos já existentes:** a regra vale só para vínculos novos. Os que já existem em produção não foram conferidos.
- **Troca de e-mail:** se a curadora mudar o e-mail na Conta da Rede, a entrada por ela é recusada até o cadastro em `public.users` ser atualizado. O código por e-mail continua valendo.
- **Conectores do Dex:** GitHub e Decidim também podem declarar um e-mail como verificado, e o Supabase não distingue de qual conector ele veio. O `connector_id` escolhe a tela, mas não é uma barreira.
