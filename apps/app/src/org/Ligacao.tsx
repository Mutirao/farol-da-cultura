import { Platform } from "react-native";
import { Texto } from "../agenda/componentes";
import { abrirPagina } from "../agenda/links";

/** Link de texto para uma página de fora do app; na web é um `<a>` em nova aba. */
export function Ligacao({ href, rotulo }: { href: string; rotulo: string }) {
  // `href` e `hrefAttrs` são do react-native-web; os tipos do React Native não os conhecem.
  const web: object = {
    href,
    hrefAttrs: { target: "_blank", rel: "noopener" },
  };
  return (
    <Texto
      {...web}
      papel="corpo"
      peso="600"
      tom="acao"
      accessibilityRole="link"
      onPress={Platform.OS === "web" ? undefined : () => void abrirPagina(href)}
      style={{ textDecorationLine: "underline" }}
    >
      {rotulo}
    </Texto>
  );
}
