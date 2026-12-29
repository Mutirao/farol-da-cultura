-- M4 — Remove o gatilho de 20261224000200_curador_por_oidc.sql.
--
-- Ele protegia o provedor `custom:conta-rede`, que ligaria o painel ao Dex. Esse caminho foi
-- aposentado antes de entrar em produção: o painel passa a usar o próprio Supabase da Conta da
-- Rede, com código SMS. No base.mutirao.org.br, auth.identities é a tabela de login de toda a
-- Rede, e o Farol não deve deixar gatilho nela sem precisar.
drop trigger validar_identidade_conta_rede on auth.identities;
drop function private.validar_identidade_conta_rede ();
