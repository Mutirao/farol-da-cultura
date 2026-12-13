-- ADR-0010 D4 — ativação humana das fontes aprovadas em 2026-12-13:
-- Rede das Artes (Funarte) e mapas.tec.br. Prévia local contra as APIs reais
-- com `rejeitadas = 0` (o Ceará já nasceu ativo; Secult Fortaleza, Cultura.CE
-- e os subsites são procedências do Ceará e não têm linha para ativar).
-- Nota: o WAF do domínio MinC recusa o cliente Node do worker com 403 (a mesma
-- busca passa no Deno da função de borda, então a sincronização manual pelo
-- painel funciona). O worker reporta "ignorada" em vez de falhar; o caminho
-- definitivo é o allowlist institucional do user-agent junto ao MinC.
update public.instancias_oficiais
set ativa = true
where slug in ('rede-das-artes', 'mapas-tec-br')
  and not ativa;
