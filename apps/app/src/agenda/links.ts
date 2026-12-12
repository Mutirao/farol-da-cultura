import { t } from "@farol/i18n";
import { setStringAsync } from "expo-clipboard";
import { openBrowserAsync } from "expo-web-browser";
import { Alert, Linking, Share } from "react-native";
import { urlWhatsApp } from "./convite";
import {
  type Espaco,
  type ModoRota,
  urlComoChegar,
  urlMapa,
  urlRotaModo,
} from "./dados";

export { urlComoChegar, urlMapa, urlRotaModo } from "./dados";

export async function abrirPagina(url: string) {
  try {
    await openBrowserAsync(url);
  } catch {
    Alert.alert(t("tabs.conta"), t("detalhe.falhaLink"));
  }
}

export async function abrirMapa(espaco: Espaco) {
  const url = urlMapa(espaco);
  if (!url) return;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(t("tabs.mapa"), t("detalhe.falhaLink"));
  }
}

export async function abrirComoChegar(espaco: Espaco) {
  const url = urlComoChegar(espaco);
  if (!url) return;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      t("detalhe.comoChegar", { nome: espaco.nome }),
      t("detalhe.falhaLink"),
    );
  }
}

export async function abrirRotaModo(espaco: Espaco, modo: ModoRota) {
  const url = urlRotaModo(espaco, modo);
  if (!url) return;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      t("detalhe.comoChegar", { nome: espaco.nome }),
      t("detalhe.falhaLink"),
    );
  }
}

/** Copia para a área de transferência; false quando o sistema recusa (quem chama avisa). */
export async function copiarTexto(texto: string) {
  if (!texto) return false;
  try {
    await setStringAsync(texto);
    return true;
  } catch {
    return false;
  }
}

export function textoEndereco(espaco: Espaco) {
  return [espaco.nome, espaco.endereco, espaco.municipio]
    .filter(Boolean)
    .join(" — ");
}

/** Abre o WhatsApp (ou o WhatsApp Web) já com a mensagem do convite. */
export async function abrirWhatsApp(mensagem: string) {
  try {
    await Linking.openURL(urlWhatsApp(mensagem));
  } catch {
    Alert.alert(t("detalhe.canalWhatsapp"), t("detalhe.falhaLink"));
  }
}

/** Folha nativa de compartilhamento do sistema; cancelar não é erro. */
export async function compartilharMensagem(mensagem: string) {
  try {
    await Share.share({ message: mensagem });
  } catch {
    Alert.alert(t("detalhe.compartilhar"), t("detalhe.falhaLink"));
  }
}
