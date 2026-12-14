import { describe, expect, it } from "vitest";
import {
  type Espaco,
  type Evento,
  filtrosIniciais,
  opcoesDeFiltros,
} from "../src/agenda/dados";
import { espacosComEventos } from "../src/agenda/espacos";

// AGORA = 2030-01-10 17:00 em Fortaleza (quinta-feira).
const AGORA = new Date("2030-01-10T20:00:00Z");
// Praça do Ferreira, Fortaleza.
const ORIGEM = { latitude: -3.7275, longitude: -38.5275 };

function espaco(
  id: number,
  nome: string,
  latitude: number | null,
  longitude: number | null,
): Espaco {
  return {
    id,
    nome,
    descricao: null,
    endereco: null,
    municipio: "Fortaleza",
    latitude,
    longitude,
    acessibilidade_fisica: [],
  };
}
// ~1,1 km a leste da origem (0,01° de longitude) e ~7,7 km (0,07°).
const PERTO = espaco(1, "Praça B", -3.7275, -38.5175);
const LONGE = espaco(2, "Arena A", -3.7275, -38.4575);
const SEM_COORDENADA = espaco(3, "Casa C", null, null);

function evento(
  id: number,
  nome: string,
  sessoes: [espaco: Espaco, inicio: string][],
): Evento {
  return {
    id,
    fonte: "teste",
    id_externo: String(id),
    procedencia: null,
    procedencia_nome: null,
    destaque: false,
    nome,
    descricao_curta: null,
    descricao_longa: null,
    classificacao_etaria: null,
    imagem_url: null,
    categorias: [],
    datas: sessoes.map(([s, inicio], i) => ({
      id: id * 10 + i,
      inicio,
      fim: null,
      preco: null,
      gratuito: true,
      espaco: s,
    })),
  };
}

describe("espacosComEventos (Mapa)", () => {
  const show = evento(1, "Show", [
    [PERTO, "2030-01-10T22:00:00Z"],
    [SEM_COORDENADA, "2030-01-11T22:00:00Z"],
  ]);
  const festa = evento(2, "Festa", [[LONGE, "2030-01-11T22:00:00Z"]]);

  it("lista só espaços com coordenadas, cada um com seus eventos, em ordem de nome", () => {
    const lista = espacosComEventos(
      [festa, show],
      filtrosIniciais,
      null,
      false,
      AGORA,
    );
    expect(lista.map((i) => i.espaco.nome)).toEqual(["Arena A", "Praça B"]);
    expect(lista[1].eventos).toEqual([show]);
    expect(lista.every((i) => i.km === null)).toBe(true);
  });

  it("com origem traz a distância e ordena por perto só quando pedido", () => {
    const porNome = espacosComEventos(
      [festa, show],
      filtrosIniciais,
      ORIGEM,
      false,
      AGORA,
    );
    expect(porNome.map((i) => i.espaco.nome)).toEqual(["Arena A", "Praça B"]);
    const porPerto = espacosComEventos(
      [festa, show],
      filtrosIniciais,
      ORIGEM,
      true,
      AGORA,
    );
    expect(porPerto.map((i) => i.espaco.nome)).toEqual(["Praça B", "Arena A"]);
    expect(porPerto[0].km).toBeGreaterThan(1);
    expect(porPerto[0].km).toBeLessThan(1.2);
    expect(porPerto[1].km).toBeGreaterThan(7);
  });

  it("um evento com duas datas no mesmo espaço conta uma vez; sem origem, por perto cai no nome", () => {
    const duas = evento(3, "Temporada", [
      [PERTO, "2030-01-10T22:00:00Z"],
      [PERTO, "2030-01-12T22:00:00Z"],
    ]);
    const lista = espacosComEventos([duas], filtrosIniciais, null, true, AGORA);
    expect(lista).toHaveLength(1);
    expect(lista[0].eventos).toEqual([duas]);
  });

  it("busca e categoria valem no Mapa como na Agenda", () => {
    const temporada = evento(5, "Temporada", [[PERTO, "2030-01-12T22:00:00Z"]]);
    const base = [festa, show, temporada];
    const nomes = (extra: Record<string, unknown>) =>
      espacosComEventos(
        base,
        { ...filtrosIniciais, ...extra },
        null,
        false,
        AGORA,
      )
        .map((i) => `${i.espaco.nome}:${i.eventos.length}`)
        .sort();
    // Sem filtro, todos os espaços, com a contagem de cada um.
    expect(nomes({})).toEqual(["Arena A:1", "Praça B:2"]);
    // Busca: "festa" só casa com o evento Festa; "praça" casa com o nome do espaço.
    expect(nomes({ busca: "festa" })).toEqual(["Arena A:1"]);
    expect(nomes({ busca: "praca" })).toEqual(["Praça B:2"]);
    // Categoria: só o evento musicais (Música), na Arena A.
    const musicais: Evento = {
      ...evento(6, "Musicaos", [[LONGE, "2030-01-11T22:00:00Z"]]),
      categorias: [{ categorias: { nome: "Música" } }],
    };
    expect(
      espacosComEventos(
        [...base, musicais],
        { ...filtrosIniciais, categorias: ["Música"] },
        null,
        false,
        AGORA,
      ).map((i) => i.espaco.nome),
    ).toEqual(["Arena A"]);
  });

  it("respeita o filtro: espaço cuja única data ficou fora do período não aparece", () => {
    const ontem = evento(4, "Ontem", [[PERTO, "2030-01-09T22:00:00Z"]]);
    expect(
      espacosComEventos([ontem], filtrosIniciais, null, false, AGORA),
    ).toEqual([]);
    const soAmanha = { ...filtrosIniciais, periodo: "amanha" };
    expect(
      espacosComEventos([show], soAmanha, null, false, AGORA).map(
        (i) => i.espaco.nome,
      ),
    ).toEqual([]);
    expect(
      espacosComEventos([festa], soAmanha, null, false, AGORA).map(
        (i) => i.espaco.nome,
      ),
    ).toEqual(["Arena A"]);
  });
});

describe("opcoesDeFiltros", () => {
  it("junta categorias, dias a partir de hoje, municípios e recursos dos eventos", () => {
    const fortaleza = {
      ...espaco(1, "Teatro José", -3.7, -38.5),
      acessibilidade_fisica: ["Rampa"],
    };
    const outraFortaleza = { ...espaco(2, "Casa 2", null, null) };
    const sobral = { ...espaco(3, "Casa 3", null, null), municipio: "Sobral" };
    const sessao = (id: number, inicio: string, espacoDaSessao: Espaco) => ({
      id,
      inicio,
      fim: null,
      preco: null,
      gratuito: true,
      espaco: espacoDaSessao,
    });
    const show: Evento = {
      ...evento(1, "Forró", []),
      categorias: [
        { categorias: { nome: "Música" } },
        { categorias: { nome: "Teatro" } },
      ],
      datas: [
        sessao(1, "2030-01-10T22:00:00Z", fortaleza),
        sessao(2, "2030-01-11T20:00:00Z", {
          ...outraFortaleza,
          municipio: "fortaleza",
        }),
        sessao(3, "2030-01-12T20:00:00Z", sobral),
      ],
    };
    expect(opcoesDeFiltros([show], AGORA)).toEqual({
      categorias: ["Música", "Teatro"],
      // Uma única fonte: o filtro de instância não ajuda (a folha só mostra com >1 opção).
      fontes: [{ slug: "teste", rotulo: "teste" }],
      // Sem procedência e fonte desconhecida: nenhuma opção de "Publicado por".
      procedencias: [],
      dias: ["2030-01-10", "2030-01-11", "2030-01-12"],
      // "Fortaleza" e "fortaleza" são o mesmo município: vira uma só opção.
      municipios: ["fortaleza", "Sobral"],
      recursos: ["Rampa"],
    });
    // Dia que já passou não vira opção de filtro.
    const antigo: Evento = {
      ...show,
      datas: [sessao(9, "2030-01-02T22:00:00Z", fortaleza)],
    };
    expect(opcoesDeFiltros([antigo], AGORA).dias).toEqual([]);
    // Ordem de exibição em pt-BR, não por código: acento vem no lugar certo.
    const beiraMar = {
      ...espaco(4, "Casa 4", null, null),
      municipio: "Água Verde",
      acessibilidade_fisica: ["É elevador", "Banheiro adaptado"],
    };
    const opcoes = opcoesDeFiltros(
      [{ ...show, datas: [sessao(5, "2030-01-12T20:00:00Z", beiraMar)] }],
      AGORA,
    );
    expect(opcoes.municipios).toEqual(["Água Verde"]);
    expect(opcoes.recursos).toEqual(["Banheiro adaptado", "É elevador"]);
    // Rótulo gravado vira uma opção, com o slug para filtrar; sem rótulo, o nome da instância.
    expect(
      opcoesDeFiltros(
        [
          {
            ...show,
            fonte: "mapa-cultural-ce",
            procedencia: "agenda-farol",
            procedencia_nome: "Agenda Farol",
          },
          { ...show, fonte: "rede-das-artes", id: 9 },
        ],
        AGORA,
      ).procedencias,
    ).toEqual([
      { slug: "agenda-farol", rotulo: "Agenda Farol" },
      { slug: "rede-das-artes", rotulo: "Rede das Artes (Funarte)" },
    ]);
    // Fontes: uma por instância distinta, em ordem alfabética pelo nome (nível 1, sempre poucas).
    expect(
      opcoesDeFiltros(
        [
          { ...show, fonte: "rede-das-artes" },
          { ...show, fonte: "mapa-cultural-ce", id: 9 },
        ],
        AGORA,
      ).fontes,
    ).toEqual([
      { slug: "mapa-cultural-ce", rotulo: "Mapa Cultural do Ceará" },
      { slug: "rede-das-artes", rotulo: "Rede das Artes (Funarte)" },
    ]);
    expect(opcoesDeFiltros([], AGORA)).toEqual({
      categorias: [],
      fontes: [],
      procedencias: [],
      dias: [],
      municipios: [],
      recursos: [],
    });
  });
});
