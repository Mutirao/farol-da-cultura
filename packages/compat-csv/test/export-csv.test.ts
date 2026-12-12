import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAPAS_EXPORT_HEADERS,
  MAPAS_EXPORT_SCHEMA_VERSION,
  renderMapasExportCsv,
} from "../src/index.ts";

// Fixture independente copiada do legado (raspagem-farol), nunca derivada da constante.
const HEADER_LINE = readFileSync(
  new URL("./fixtures/mapas-eventos-v1-header.csv", import.meta.url),
  "utf8",
).trimEnd();

/** Parser RFC 4180 mínimo para `;` e CRLF, usado só para conferir a saída gerada. */
function parseSemicolonCsv(csv: string): string[][] {
  const input = csv.startsWith("\uFEFF") ? csv.slice(1) : csv;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ";") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && input[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

describe("renderMapasExportCsv", () => {
  const startsAt = new Date("2026-10-10T22:00:00.000Z"); // 19:00 em Fortaleza
  const endsAt = new Date("2026-10-11T04:00:00.000Z"); // 01:00 do dia 11 em Fortaleza

  it("emite cabeçalho literal de 29 colunas, BOM UTF-8, delimitador ; e CRLF", () => {
    const csv = renderMapasExportCsv([]);
    expect(MAPAS_EXPORT_SCHEMA_VERSION).toBe("mapas-eventos-v1");
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
    const [headerLine] = csv.slice(1).split("\r\n");
    expect(headerLine).toBe(HEADER_LINE);
    expect(MAPAS_EXPORT_HEADERS).toHaveLength(29);
  });

  it("projeta campos do evento nas colunas do contrato no fuso America/Fortaleza", () => {
    const csv = renderMapasExportCsv([
      {
        title: "Show de Teste",
        description: "Descrição com acentuação: ção, ã, é",
        startsAt,
        endsAt,
        isFree: true,
        sourceUrl: "https://www.sympla.com.br/evento/x/1",
        avatarUrl: "https://img.sympla.com.br/x.jpg",
        spaceName: "Teatro São José",
      },
    ]);
    const [headers, row] = parseSemicolonCsv(csv);
    expect(headers).toHaveLength(29);
    expect(row).toHaveLength(29);
    const byName = Object.fromEntries(
      (headers ?? []).map((h, i) => [h, row?.[i] ?? ""]),
    );
    expect(byName["Nome (até 110 caracteres)"]).toBe("Show de Teste");
    expect(byName["Data inicial"]).toBe("10/10/2026");
    expect(byName["Data final"]).toBe("11/10/2026");
    expect(byName["Hora inicial"]).toBe("19:00");
    expect(byName["Hora Final"]).toBe("01:00");
    expect(byName.Acesso).toBe("Gratuito");
    expect(byName.Espaço).toBe("Teatro São José");
    expect(byName["Link para ingresso / inscrição"]).toBe(
      "https://www.sympla.com.br/evento/x/1",
    );
    expect(byName["Link para imagem de Divulgação"]).toBe(
      "https://img.sympla.com.br/x.jpg",
    );
  });

  it("trunca nome em 110 e descrição em 900 code points, contando caracteres truncados", () => {
    const csv = renderMapasExportCsv([
      {
        title: "T".repeat(150),
        description: "D".repeat(1000),
        startsAt: null,
        endsAt: null,
        isFree: false,
        sourceUrl: null,
        avatarUrl: null,
        spaceName: "",
      },
    ]);
    const [headers, cells] = parseSemicolonCsv(csv);
    const col = (name: string) => cells?.[headers?.indexOf(name) ?? -1];
    expect(col("Nome (até 110 caracteres)")).toHaveLength(110);
    expect(col("Descrição curta (até 900 caracteres)")).toHaveLength(900);
    expect(col("Qtd. Caracteres")).toBe("900");
    expect(col("Data final")).toBe("");
    expect(col("Acesso")).toBe("");
  });

  it("protege células contra fórmula, inclusive com espaço ou caractere de controle à frente", () => {
    const csv = renderMapasExportCsv([
      {
        title: '=HYPERLINK("http://evil")',
        description: "\t\u0000+1+1",
        startsAt: null,
        endsAt: null,
        isFree: false,
        sourceUrl: "  -cmd",
        avatarUrl: null,
        spaceName: "\u0007@cmd",
      },
    ]);
    const [headers, cells] = parseSemicolonCsv(csv);
    const col = (name: string) => cells?.[headers?.indexOf(name) ?? -1];
    expect(col("Nome (até 110 caracteres)")).toBe(
      '\'=HYPERLINK("http://evil")',
    );
    expect(col("Descrição curta (até 900 caracteres)")).toBe("'\u0000+1+1");
    expect(col("Link para ingresso / inscrição")).toBe("'  -cmd");
    expect(col("Espaço")).toBe("'\u0007@cmd");
  });

  it("escapa delimitador, aspas e quebra de linha sem deslocar as 29 colunas", () => {
    const csv = renderMapasExportCsv([
      {
        title: 'Café; "Azul"',
        description: "<p>Primeira &amp; segunda</p>\n<p>Linha</p>",
        startsAt: new Date("2026-10-11T02:59:00Z"),
        endsAt: null,
        isFree: false,
        sourceUrl: "https://example.org/?a=1;b=2",
        avatarUrl: null,
        spaceName: 'Sala; "A"\nAnexo',
      },
    ]);
    const [headers, cells] = parseSemicolonCsv(csv);
    expect(cells).toHaveLength(29);
    const col = (name: string) => cells?.[headers?.indexOf(name) ?? -1];
    expect(col("Nome (até 110 caracteres)")).toBe('Café; "Azul"');
    expect(col("Descrição curta (até 900 caracteres)")).toBe(
      "Primeira & segunda Linha",
    );
    expect(col("Data inicial")).toBe("10/10/2026");
    expect(col("Data final")).toBe("10/10/2026");
    expect(col("Hora inicial")).toBe("23:59");
    expect(col("Hora Final")).toBe("");
    expect(col("Espaço")).toBe('Sala; "A"\nAnexo');
    expect(col("Link para ingresso / inscrição")).toBe(
      "https://example.org/?a=1;b=2",
    );
  });

  it("preserva code points Unicode e conta o apóstrofo do guard dentro dos 900 caracteres", () => {
    const csv = renderMapasExportCsv([
      {
        title: "😀".repeat(111),
        description: `<b>=</b>${"🎵".repeat(901)}`,
        startsAt: null,
        endsAt: null,
        isFree: false,
        sourceUrl: null,
        avatarUrl: null,
        spaceName: "",
      },
    ]);
    const [headers, cells] = parseSemicolonCsv(csv);
    const col = (name: string) => cells?.[headers?.indexOf(name) ?? -1] ?? "";
    expect(col("Nome (até 110 caracteres)")).toBe("😀".repeat(110));
    const description = col("Descrição curta (até 900 caracteres)");
    expect(description.startsWith("'= ")).toBe(true);
    expect(Array.from(description)).toHaveLength(900);
    expect(col("Qtd. Caracteres")).toBe("900");
    expect(description).not.toContain("\uFFFD");
  });

  it("respeita fuso IANA explícito para outras cidades/instâncias", () => {
    const csv = renderMapasExportCsv(
      [
        {
          title: "Show em Manaus",
          description: null,
          startsAt: new Date("2026-10-11T03:30:00.000Z"), // 00:30 Fortaleza, 23:30 dia 10 Manaus (-04:00)
          endsAt: null,
          isFree: false,
          sourceUrl: null,
          avatarUrl: null,
          spaceName: "Teatro Amazonas",
        },
      ],
      "America/Manaus",
    );
    const [headers, cells] = parseSemicolonCsv(csv);
    const col = (name: string) => cells?.[headers?.indexOf(name) ?? -1];
    expect(col("Data inicial")).toBe("10/10/2026");
    expect(col("Hora inicial")).toBe("23:30");
  });
});
