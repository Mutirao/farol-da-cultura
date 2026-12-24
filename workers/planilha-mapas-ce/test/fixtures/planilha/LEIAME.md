# LEIAME — test/fixtures/planilha

- **Origem:** planilha Google do Farol ("Programação Farol da Cultura"), abas
  exportadas em CSV em 23/12/2026. O ID fica fora do repositório, que é público.
- **Números de linha** abaixo são os da aba `Eventos` na planilha original
  (linha 1 = cabeçalho; a linha 2 é o primeiro evento). Os CSVs de amostra
  mantêm a ordem original, mas as posições dentro da amostra são outras.
- **As colunas `Publicar`, `ID no Mapa` e `Retorno do envio` ainda NÃO existem na
  planilha real.** Elas fazem parte do desenho (três colunas novas no fim da aba)
  e o contrato espera recebê-las na chave `linha` quando existirem. Os fixtures
  não as contêm; quem testa o mapeamento deve acrescentá-las na entrada.

## Arquivos

| Arquivo | Conteúdo |
| --- | --- |
| `eventos-amostra.csv` | Cabeçalho + 94 linhas da aba `Eventos` (de 3.516) escolhidas por critério (ver abaixo). |
| `espacos-amostra.csv` | 47 linhas da aba `Espaço` usadas pelos eventos da amostra (inclui os 10 casos de nome repetido). |
| `espelho.csv` | A aba `Espelho_Mapa` inteira (41 linhas de dados): o que o importador manual produz hoje. |
| `configuracao.csv` | A aba `Configuração` inteira: selo 34, publicador 171686, projeto 7203. |

## O que cada caso cobre (linhas da aba Eventos)

- Linha normal `Validado` com coluna A `FALSE`: 3296–3298 (e as de `completude`).
- `PUBLICADO` com coluna A `TRUE`: 2, 3, 4.
- Hora digitada na coluna `Data final` (sujeira): 2338, 2345, 2560.
- Hora `A confirmar`: 3421, 3452, 3454.
- Datas `dd/mm/aa`: 2, 3, 4 · `d/m/aaaa`: 3283–3285 · `dd/mm/aaaa`: 1055, 1262, 1275.
- Classificação `livre`/`Livre`: 3, 4, 5 · `19 anos`: 1091, 1212.
- `Área` vazia: 1893, 3029, 3030 · `Área` = `Gastronomia e Cultura Alimentar`: 29, 30, 280.
- `Frequencia` `semanal` com dias marcados `x`: 1508–1510.
- `Público` `Adolescente;Adulto`: 60, 2339, 2340.
- Espaço que não está na aba `Espaço` (erro esperado): 1497, 1500, 2233.
- Espaço com nome repetido na aba `Espaço` (ambiguidade): 2, 7, 9.
- Imagem vazia: 352, 893, 949.
- Linhas de `Eventos` que correspondem às de `Espelho_Mapa` por nome + data
  (paridade c1): 3296–3336, 3393, 3397–3410 (56 linhas; algumas linhas do
  espelho casam com mais de um evento e vice-versa — é a sujeira real).

## Observações medidas na amostra

- `espacos-amostra.csv` tem 51 nomes usados; 4 nomes usados pelos eventos não
  existem na aba `Espaço` (os casos "fora da aba" acima) e por isso não têm
  linha no arquivo.
- A coluna A (checkbox "publicado") não tem cabeçalho; no CSV o primeiro campo
  da linha é `TRUE`/`FALSE` sem nome de coluna. O contrato mapeia isso para a
  chave `publicado`.
- As linhas 3296+ começam a faixa usada pela aba `Consulta` (Validado + não
  publicado), que alimenta o `Espelho_Mapa` hoje.
