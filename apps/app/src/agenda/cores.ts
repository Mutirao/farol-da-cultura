import { useColorScheme } from "react-native";
import { MARCA } from "../org/marca";

export function useCores() {
  return MARCA.cores[useColorScheme() === "dark" ? "dark" : "light"];
}
