import { marcaDaOrg } from "@farol/tokens/org";
import { orgDoAmbiente } from "./recorte";

/** Organização e marca deste build. */
export const ORG = orgDoAmbiente();
export const MARCA = marcaDaOrg(ORG);
