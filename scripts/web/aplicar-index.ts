// Aplica a og:image absoluta ao index.html do export web (o domínio só é
// conhecido na publicação). Usado pelo Dockerfile do cluster e pela mesma
// regra de scripts/web/publicar.ts (regra pura em web-lib.ts).
import { readFileSync, writeFileSync } from "node:fs";
import { tornarImagemAbsoluta } from "./web-lib.ts";

const pasta = process.argv[2] ?? "/repo/apps/app/dist";
const webUrl = process.env.EXPO_PUBLIC_WEB_URL;
if (!webUrl) throw new Error("EXPO_PUBLIC_WEB_URL ausente no ambiente");

const caminho = `${pasta}/index.html`;
writeFileSync(
  caminho,
  tornarImagemAbsoluta(readFileSync(caminho, "utf8"), webUrl),
);
console.log(`ok ${caminho}`);
