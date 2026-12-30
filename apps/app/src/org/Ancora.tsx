import { control, radius, spacing } from "@farol/tokens/native";
import { Platform, Pressable } from "react-native";
import { Texto } from "../agenda/componentes";
import { useCores } from "../agenda/cores";
import { abrirPagina } from "../agenda/links";

/**
 * Link de página inteira com cara de botão: uma rota de servidor (o login) ou outro site (o
 * Mapas). Na web é um `<a href>` de verdade, que o roteador não intercepta; no aparelho abre o
 * navegador. `marcador` vira atributo `data-*` na web.
 */
export function Ancora({
  href,
  rotulo,
  novaAba = false,
  marcador,
  variante = "primario",
}: {
  href: string;
  rotulo: string;
  novaAba?: boolean;
  marcador?: Record<string, string>;
  variante?: "primario" | "secundario";
}) {
  const cores = useCores();
  const primario = variante === "primario";
  // `href`, `hrefAttrs` e `dataSet` são do react-native-web; os tipos do React Native não os conhecem.
  const web: object = {
    href,
    hrefAttrs: novaAba ? { target: "_blank", rel: "noopener" } : undefined,
    dataSet: marcador,
  };
  return (
    <Pressable
      {...web}
      accessibilityRole="link"
      accessibilityLabel={rotulo}
      onPress={Platform.OS === "web" ? undefined : () => void abrirPagina(href)}
      style={{
        minHeight: control.md,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: spacing["4"],
        borderRadius: radius["4xl"],
        borderWidth: 1.5,
        borderColor: primario ? cores.hero : cores.input,
        backgroundColor: primario ? cores.hero : "transparent",
      }}
    >
      <Texto
        papel="corpo"
        peso="600"
        style={{ color: primario ? cores.heroForeground : cores.foreground }}
      >
        {rotulo}
      </Texto>
    </Pressable>
  );
}
