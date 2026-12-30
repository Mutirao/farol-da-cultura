import { Texto } from "../agenda/componentes";

/**
 * Data e hora de um evento como `<time datetime>` de verdade na web (o juiz lê `datetime` e
 * `dateTime`); no aparelho é só o `Texto` (Tempo.tsx). O estilo fica no `Texto`: num elemento do
 * DOM, `lineHeight` sem unidade é multiplicador, não pixels.
 */
export function Tempo({ iso, children }: { iso: string; children: string }) {
  return (
    <time dateTime={iso}>
      <Texto papel="apoio" tom="apoio">
        {children}
      </Texto>
    </time>
  );
}
