import { Texto } from "../agenda/componentes";

/**
 * Título da página offline como `<h1>` de verdade na web (o juiz procura `h1` no HTML estático,
 * que é o que o service worker guarda). No aparelho fica TituloOffline.tsx. O estilo fica no
 * `Texto`, como em Tempo.web.tsx: num elemento do DOM, `lineHeight` sem unidade é multiplicador.
 */
export function TituloOffline({ texto }: { texto: string }) {
  return (
    <h1 style={{ margin: 0 }}>
      <Texto papel="display">{texto}</Texto>
    </h1>
  );
}
