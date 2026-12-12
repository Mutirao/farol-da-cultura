import { File, Paths } from "expo-file-system";

// A tela de boas-vindas aparece só na primeira abertura; o marcador é um arquivo
// vazio de propósito: nada do usuário é gravado.
const marcador = () => new File(Paths.document, "boas-vindas-v1");

export async function boasVindasVistas(): Promise<boolean> {
  return marcador().exists;
}

export async function marcarBoasVindasVistas(): Promise<void> {
  marcador().create({ overwrite: true });
}
