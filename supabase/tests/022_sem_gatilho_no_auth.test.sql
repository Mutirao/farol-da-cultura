-- M4 — O Farol não deixa gatilho no schema auth, que no base é o login de toda a Rede.
-- Quem é ou não curadora está em 003_curadoria_acesso e 025_conta_compartilhada.

begin;
select plan(2);

select is_empty(
  $$select t.tgname
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_proc p on p.oid = t.tgfoid
    where c.relnamespace = 'auth'::regnamespace and not t.tgisinternal
      and p.pronamespace = 'private'::regnamespace$$,
  'nenhum gatilho do Farol nas tabelas do Auth');
select hasnt_function('private', 'validar_identidade_conta_rede', 'a função do gatilho saiu');

select * from finish();
rollback;
