// Renderer puro do CSV compatível com o importador de eventos do Mapas
// Culturais (`schema_version = 'mapas-eventos-v1'`, 29 colunas). Portado de
// `raspagem-farol/src/exports/export-csv.ts` (U4.1), sem dependências externas.
// Delimitador `;`, UTF-8 com BOM, quebra de linha CRLF (`\r\n`).
export const MAPAS_EXPORT_SCHEMA_VERSION = "mapas-eventos-v1";

export const MAPAS_EXPORT_HEADERS = [
  "Validação",
  "Status",
  "Nome (até 110 caracteres)",
  "Nome do Artista",
  "Descrição curta (até 900 caracteres)",
  "Qtd. Caracteres",
  "Frequencia",
  "Data inicial",
  "Data final",
  "Seg",
  "Ter",
  "Qua",
  "Qui",
  "Sex",
  "Sáb",
  "Dom",
  "Hora inicial",
  "Hora Final",
  "Espaço",
  "Projeto",
  "Organizador",
  "Área",
  "Classificação indicativa",
  "Público",
  "Acessibilidade",
  "Acesso",
  "Link para ingresso / inscrição",
  "Link para imagem de Divulgação",
  "Observações",
] as const;

const NAME_MAX = 110;
const DESCRIPTION_MAX = 900;
const DEFAULT_TIME_ZONE = "America/Fortaleza";

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

/** Remove tags HTML, decodifica entidades básicas e colapsa espaços. */
export function cleanText(input: string | null | undefined): string {
  if (!input) return "";
  const withoutTags = input.replace(/<[^>]*>/g, " ");
  const decoded = withoutTags.replace(
    /&(?:amp|lt|gt|quot|#39|apos|nbsp);/g,
    (entity) => ENTITIES[entity] ?? entity,
  );
  return decoded.replace(/\s+/g, " ").trim();
}

export interface ExportCsvRow {
  title: string;
  description: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  isFree: boolean;
  sourceUrl: string | null;
  avatarUrl: string | null;
  spaceName: string;
}

function truncate(value: string, max: number): string {
  return Array.from(value).slice(0, max).join("");
}

/** Dados da fonte não são confiáveis: bloqueia fórmula mesmo com espaço ou controle à frente. */
function safeCell(value: string | null): string {
  const text = value ?? "";
  return /^[\s\p{C}]*[=+\-@]/u.test(text) ? `'${text}` : text;
}

/** O apóstrofo do guard entra no limite de caracteres do contrato. */
function boundedText(value: string, max: number): string {
  return truncate(safeCell(cleanText(value)), max);
}

function escapeCsvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

/**
 * Renderiza o CSV de 29 colunas no fuso IANA do destino (padrão Ceará:
 * `America/Fortaleza`). Inclui BOM UTF-8 e CRLF após cada linha.
 */
export function renderMapasExportCsv(
  rows: readonly ExportCsvRow[],
  timeZone = DEFAULT_TIME_ZONE,
): string {
  const localDate = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const localTime = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const formatDate = (value: Date | null) =>
    value ? localDate.format(value) : "";
  const formatTime = (value: Date | null) =>
    value ? localTime.format(value) : "";

  const records: string[][] = [
    [...MAPAS_EXPORT_HEADERS],
    ...rows.map((row) => {
      const description = boundedText(row.description ?? "", DESCRIPTION_MAX);
      return [
        "", // Validação
        "", // Status
        boundedText(row.title, NAME_MAX),
        "", // Nome do Artista
        description,
        String(Array.from(description).length),
        "", // Frequencia
        formatDate(row.startsAt),
        formatDate(row.endsAt ?? row.startsAt),
        "", // Seg
        "", // Ter
        "", // Qua
        "", // Qui
        "", // Sex
        "", // Sáb
        "", // Dom
        formatTime(row.startsAt),
        formatTime(row.endsAt),
        safeCell(row.spaceName),
        "", // Projeto
        "", // Organizador
        "", // Área
        "", // Classificação indicativa
        "", // Público
        "", // Acessibilidade
        row.isFree ? "Gratuito" : "",
        safeCell(row.sourceUrl),
        safeCell(row.avatarUrl),
        "", // Observações
      ];
    }),
  ];

  const lines = records.map((record) => record.map(escapeCsvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
