import { Texto } from "../agenda/componentes";

/** Título da página offline no aparelho (na web vira `<h1>` de verdade: TituloOffline.web.tsx). */
export function TituloOffline({ texto }: { texto: string }) {
  return (
    <Texto papel="display" accessibilityRole="header">
      {texto}
    </Texto>
  );
}
