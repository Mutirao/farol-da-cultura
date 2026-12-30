import { NativeTabs } from "expo-router/native-tabs";
import { Platform } from "react-native";
import { useCores } from "../../agenda/cores";
import { ICONES } from "../../org/abas";
import { CONTRATO } from "../../org/marca";

export const unstable_settings = { initialRouteName: "index" };

export default function TabLayout() {
  const cores = useCores();
  return (
    // Na web a aba ativa fica sobre a pílula escura da biblioteca: o amarelo da marca contrasta; no aparelho, o azul.
    <NativeTabs tintColor={Platform.OS === "web" ? cores.sun : cores.brandLink}>
      {CONTRATO.abas.map(({ rota, rotulo }) => (
        <NativeTabs.Trigger key={rota} name={rota}>
          <NativeTabs.Trigger.Icon {...ICONES[rota]} />
          <NativeTabs.Trigger.Label>{rotulo}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
