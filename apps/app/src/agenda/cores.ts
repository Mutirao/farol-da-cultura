import { colors } from "@farol/tokens/native";
import { useColorScheme } from "react-native";

export function useCores() {
  return colors[useColorScheme() === "dark" ? "dark" : "light"];
}
