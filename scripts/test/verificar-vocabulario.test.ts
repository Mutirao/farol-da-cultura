import { describe, expect, it } from "vitest";
import {
  extrairPin,
  type No,
  type Pin,
  verificarPin,
} from "../contrato/verificar-vocabulario.ts";

// Vocabulário mínimo: Thing.name (herdada), Event.startDate, MusicEvent < Event, Place.geo.
const grafo: No[] = [
  { "@id": "schema:Thing", "@type": "rdfs:Class" },
  {
    "@id": "schema:Event",
    "@type": "rdfs:Class",
    "rdfs:subClassOf": { "@id": "schema:Thing" },
  },
  {
    "@id": "schema:MusicEvent",
    "@type": "rdfs:Class",
    "rdfs:subClassOf": { "@id": "schema:Event" },
  },
  {
    "@id": "schema:Place",
    "@type": "rdfs:Class",
    "rdfs:subClassOf": { "@id": "schema:Thing" },
  },
  {
    "@id": "schema:name",
    "@type": "rdf:Property",
    "schema:domainIncludes": { "@id": "schema:Thing" },
  },
  {
    "@id": "schema:startDate",
    "@type": "rdf:Property",
    "schema:domainIncludes": [{ "@id": "schema:Event" }],
  },
  {
    "@id": "schema:geo",
    "@type": ["rdf:Property"],
    "schema:domainIncludes": { "@id": "schema:Place" },
  },
];

const pin = (p: Partial<Pin>): Pin => ({
  propriedades: {},
  subtipos: {},
  ...p,
});

describe("verificarPin", () => {
  it("aceita propriedade própria, herdada e subtipo", () => {
    expect(
      verificarPin(
        pin({
          propriedades: { Event: ["name", "startDate"], Place: ["geo"] },
          subtipos: { Event: ["MusicEvent"] },
        }),
        grafo,
      ),
    ).toEqual([]);
  });

  it("acusa propriedade de outro tipo, inexistente e tipo inexistente", () => {
    expect(
      verificarPin(
        pin({
          propriedades: {
            Event: ["geo", "naoExiste"],
            Fantasia: ["name"],
          },
        }),
        grafo,
      ),
    ).toEqual([
      "Event.geo não existe (domínio: Place)",
      "propriedade inexistente: naoExiste",
      "tipo inexistente: Fantasia",
    ]);
  });

  it("acusa subtipo que não descende do pai ou não existe", () => {
    expect(
      verificarPin(pin({ subtipos: { Place: ["MusicEvent", "Nada"] } }), grafo),
    ).toEqual([
      "MusicEvent não é subtipo de Place",
      "subtipo inexistente: Nada",
    ]);
  });
});

describe("extrairPin", () => {
  it("lê o JSON entre os marcadores do teste pgTAP", () => {
    // Concatenado: `$json${` dentro de um template literal viraria interpolação.
    const json = '{"propriedades": {"Event": ["name"]}, "subtipos": {}}';
    const sql = `x\n-- pin:begin\nselect set_config('a', $json$${json}$json$, true);\n-- pin:end`;
    expect(extrairPin(sql).propriedades).toEqual({ Event: ["name"] });
  });

  it("falha sem marcadores", () => {
    expect(() => extrairPin("select 1;")).toThrow("pin não encontrado");
  });
});
