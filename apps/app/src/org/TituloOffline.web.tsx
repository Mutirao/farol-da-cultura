import { typography } from "@farol/tokens/native";
import { useCores } from "../agenda/cores";

/**
 * Título da página offline como `<h1>` de verdade na web (o juiz procura `h1` no HTML estático,
 * que é o que o service worker guarda). No aparelho fica TituloOffline.tsx.
 */
export function TituloOffline({ texto }: { texto: string }) {
  const cores = useCores();
  const tipo = typography.display;
  return (
    <h1
      style={{
        color: cores.foreground,
        fontSize: tipo.size,
        lineHeight: tipo.lineHeight,
        fontWeight: tipo.weight,
        letterSpacing: tipo.tracking,
        margin: 0,
      }}
    >
      {texto}
    </h1>
  );
}
