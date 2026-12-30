import { contratoDaOrg, marcaDaOrg } from "@farol/tokens/org";
import { orgDoAmbiente } from "./recorte";

/** Organização, contrato e marca deste build. */
export const ORG = orgDoAmbiente();
export const CONTRATO = contratoDaOrg(ORG);
export const MARCA = marcaDaOrg(ORG);

/**
 * Superfície do build (EXPO_PUBLIC_SUPERFICIE). Com `app`, outra organização ganha o app dela:
 * as abas do contrato, as rotas de src/app-<org> e o login. Sem a variável o build é a agenda: as
 * abas do Farol com a marca da organização. No Farol a variável não muda nada.
 */
export const APP_DA_ORG =
  ORG !== null && process.env.EXPO_PUBLIC_SUPERFICIE === "app";

/** Abas da barra, na ordem. */
export const ABAS = (APP_DA_ORG ? CONTRATO : contratoDaOrg(null)).abas;
