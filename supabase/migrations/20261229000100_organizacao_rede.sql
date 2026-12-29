-- T5 (ADR-0015, docs/contrato-schema-org-v1.md §9): cadastra a organização `rede`.
--
-- O recorte da Rede é o subsite dela no mapas.tec.br (subsite 2), decisão do Lucas em 28/12/2026.
-- O subsite não é coluna de `public.eventos`: a coleta o grava como procedência
-- `rede-soberania-digital` (workers/coleta/src/procedencia.ts). As duas dimensões se combinam por
-- E, então nenhum outro evento do mapas.tec.br entra. Sem município: não restringe por cidade.

insert into public.organizacoes (id, nome, instancias, municipios, procedencias)
values ('rede', 'Rede pela Soberania Digital', '{mapas-tec-br}', '{}', '{rede-soberania-digital}')
on conflict (id) do nothing;
