-- Quando a agenda foi sincronizada pela última vez (transparência da fonte oficial, D2).
-- `importar_agenda` já incrementa `versao` a cada execução bem-sucedida; o gatilho só carimba
-- esse instante, sem reescrever a função. A leitura pública devolve apenas um timestamp.

alter table private.versao_importacao_agenda
  add column atualizada_em timestamptz;

create function private.carimbar_atualizada_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizada_em := now();
  return new;
end;
$$;

create trigger carimbar_atualizada_em
before update of versao on private.versao_importacao_agenda
for each row
when (old.versao is distinct from new.versao)
execute function private.carimbar_atualizada_em();

-- Fonte desconhecida, inativa ou de cobertura parcial devolve null (não é erro para leitura pública).
create function public.agenda_atualizada_em(p_fonte text default 'mapa-cultural-ce')
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select v.atualizada_em
  from private.versao_importacao_agenda v
  join public.instancias_oficiais i on i.slug = v.fonte
  where v.fonte = p_fonte and i.ativa and i.cobertura_integral
$$;

revoke all on function public.agenda_atualizada_em(text) from public;
grant execute on function public.agenda_atualizada_em(text) to anon, authenticated;
