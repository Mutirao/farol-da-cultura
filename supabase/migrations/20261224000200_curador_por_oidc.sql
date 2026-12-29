-- T4 — Curadora entra no painel pela Conta da Rede (Dex, provedor `custom:conta-rede` do
-- Supabase Auth). Ver ADR-0015 e docs/relatorios/2026-12-24-sondagem-login-kit.md.
--
-- O Auth liga a identidade nova à conta que já tem o mesmo e-mail, e current_curator()
-- (20261117000200) continua sendo a única porta: só vale para a conta já vinculada, em
-- private.curator_identities, a um public.users ativo com papel curator. Nada aqui cria
-- esse vínculo: ele segue sendo ato administrativo, e nenhuma conta nasce curadora.
--
-- O que falta é impedir que a identidade errada chegue à conta da curadora. Com "Confirm
-- email" desligado, o Auth trata todo e-mail como verificado e ligaria à curadora uma
-- conta do Dex que só declara o e-mail dela. O gatilho roda na transação do login, então
-- a recusa desfaz tudo: não sobra identidade, sessão nem conta órfã.

-- Lê identity_data, gravado pelo Auth a partir do id_token, nunca user_metadata (editável
-- pela própria pessoa). security definer: o papel do Auth não lê private nem public.users.
create or replace function private.validar_identidade_conta_rede ()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if new.identity_data ->> 'email_verified' is distinct from 'true' then
    raise exception 'conta_rede_email_nao_verificado';
  end if;

  -- Conta de curadora só aceita a Conta da Rede com o e-mail da própria curadora. Cobre
  -- também a troca de e-mail no Dex depois do primeiro login, que segue o `sub`.
  if exists (
    select 1
    from private.curator_identities ci
    join public.users u on u.id = ci.user_id
    where ci.auth_user_id = new.user_id
      and lower(trim(u.email))
        is distinct from lower(trim(new.identity_data ->> 'email'))
  ) then
    raise exception 'conta_rede_email_diferente_do_curador';
  end if;

  return new;
end;
$$;

revoke all on function private.validar_identidade_conta_rede ()
from public, anon, authenticated;

create trigger validar_identidade_conta_rede
  before insert or update on auth.identities
  for each row
  when (new.provider = 'custom:conta-rede')
  execute function private.validar_identidade_conta_rede ();
