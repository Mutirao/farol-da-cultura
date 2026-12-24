import { Host } from "@expo/ui";
import type { ReactNode } from "react";
import { useColorScheme } from "react-native";
export function NativeUIProvider({
  children,
  seedColor,
  matchContents = false,
}: {
  children: ReactNode;
  /** Cor da marca do build (`brandLink`): tint no iOS e semente do Material 3. */
  seedColor: string;
  matchContents?: boolean | { vertical?: boolean; horizontal?: boolean };
}) {
  const mode = useColorScheme() === "dark" ? "dark" : "light";
  return (
    <Host
      colorScheme={mode}
      seedColor={seedColor}
      matchContents={matchContents}
      style={matchContents ? undefined : { flex: 1 }}
    >
      {children}
    </Host>
  );
}
