import { typography } from "@farol/tokens/native";
import { useCores } from "../agenda/cores";

/**
 * Data e hora de um evento como `<time datetime>` de verdade na web (o juiz lê `datetime` e
 * `dateTime`); no aparelho o mesmo componente vira `Texto` (Tempo.tsx).
 */
export function Tempo({ iso, children }: { iso: string; children: string }) {
  const cores = useCores();
  const tipo = typography.apoio;
  return (
    <time
      dateTime={iso}
      style={{
        color: cores.mutedForeground,
        fontSize: tipo.size,
        lineHeight: tipo.lineHeight,
      }}
    >
      {children}
    </time>
  );
}
