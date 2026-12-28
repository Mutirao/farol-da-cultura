-- T6 (ADR-0015, docs/contrato-schema-org-v1.md §9): cadastra a organização `farol`.
--
-- `farol` é a agenda inteira. O app trata EXPO_PUBLIC_ORG ausente, vazia ou `farol` sem ler esta
-- tabela; esta linha faz `p_org=farol` no contrato v1.1 dar o mesmo resultado. Por isso o recorte
-- é só por instância, com todas as instâncias oficiais do catálogo, sem município e sem
-- procedência: `public.eventos` só recebe dados pela sincronização com essas instâncias (ADR-0009).
--
-- Instância oficial nova entra também aqui, por migração própria: senão o app mostra os eventos
-- dela e `p_org=farol` não. O pgTAP 023 falha quando as duas listas se separam.
--
-- RASCUNHO até o aceite da T6 (Farol como organização do piloto). Não aplicar no Supabase
-- hospedado antes disso. A linha `rede` fica de fora: o recorte da Rede ainda não foi decidido.

insert into public.organizacoes (id, nome, instancias, municipios, procedencias)
select 'farol', 'Farol da Cultura', array_agg(i.slug order by i.slug), '{}', '{}'
from public.instancias_oficiais i
having count(*) > 0
on conflict (id) do nothing;
