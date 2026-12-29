-- M3 — Fecha as sequências do Farol para os papéis da API.
--
-- As migrações do Farol revogaram as tabelas, mas não as sequências: anon e authenticated
-- ficaram com o que os default privileges do Supabase dão (UPDATE, e USAGE/SELECT onde a
-- exposição automática está ligada), isto é, nextval e setval. O PostgREST não expõe essas
-- funções, então não havia caminho pela API; mas no base.mutirao.org.br toda conta da Rede
-- é `authenticated`, e o Farol não pode depender só disso.
--
-- Lista explícita, e não "all sequences in schema public": o public do base é compartilhado.
-- Quem insere (importação, coleta e curadoria) roda como service_role ou por função
-- security definer, então nada muda para eles. Teste: 025_conta_compartilhada.sql.
revoke all on sequence
  public.espacos_id_seq,
  public.eventos_id_seq,
  public.eventos_datas_id_seq,
  public.categorias_id_seq,
  public.sources_id_seq,
  public.connectors_id_seq,
  public.events_id_seq,
  public.spaces_id_seq,
  public.event_space_candidates_id_seq,
  public.job_runs_id_seq,
  public.exports_id_seq,
  public.export_items_id_seq,
  public.users_id_seq,
  public.login_tokens_id_seq,
  public.avisos_publicos_id_seq
from public, anon, authenticated;
