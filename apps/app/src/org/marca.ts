import { contratoDaOrg, marcaDaOrg } from "@farol/tokens/org";
import { orgDoAmbiente } from "./recorte";

/** Organização, contrato e marca deste build. */
export const ORG = orgDoAmbiente();
export const CONTRATO = contratoDaOrg(ORG);
export const MARCA = marcaDaOrg(ORG);
