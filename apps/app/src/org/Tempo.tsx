import { Texto } from "../agenda/componentes";

/** Data e hora de um evento (`<time datetime>` na web; texto no aparelho). */
export function Tempo({
  iso: _iso,
  children,
}: {
  iso: string;
  children: string;
}) {
  return (
    <Texto papel="apoio" tom="apoio">
      {children}
    </Texto>
  );
}
