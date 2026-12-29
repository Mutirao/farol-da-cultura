-- PROPOSTA para a T4 (não é migração): só aplicada no banco descartável da sondagem.
-- Recusa, dentro da transação do login, qualquer identidade da Conta da Rede cujo e-mail o
-- Dex não deu como verificado. Vale mesmo com "Confirm email" desligado no Auth, caso em que
-- o Supabase trataria o e-mail como verificado e vincularia a conta à curadora.
-- Lê identity_data (gravado pelo Auth), nunca user_metadata (editável pela pessoa).
create or replace function private.exigir_email_verificado_conta_rede ()
  returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.identity_data ->> 'email_verified' is distinct from 'true' then
    raise exception 'conta_rede_email_nao_verificado';
  end if;
  return new;
end;
$$;

revoke all on function private.exigir_email_verificado_conta_rede ()
from public, anon, authenticated;

create trigger exigir_email_verificado_conta_rede
  before insert or update of identity_data on auth.identities
  for each row
  when (new.provider = 'custom:conta-rede')
  execute function private.exigir_email_verificado_conta_rede ();
