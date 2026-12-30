// A barra do app da Rede: as abas do contrato e, fora dela, o Início, que continua sendo a tela de
// /app. O navegador de abas só abre rota que tem gatilho, e um gatilho `hidden` não abre; por isso
// na web o gatilho do Início existe e o CSS de ../+html.tsx o tira da barra. No aparelho não há
// esse gatilho (o Android aceita no máximo cinco): o app abre no Agora.
import { t } from "@farol/i18n";
import { NativeTabs } from "expo-router/native-tabs";
import { Platform } from "react-native";
import { useCores } from "../../agenda/cores";
import { ICONES } from "../../org/abas";
import { ABAS } from "../../org/marca";

export const unstable_settings = { initialRouteName: "index" };

export default function TabLayout() {
  const cores = useCores();
  return (
    <NativeTabs tintColor={Platform.OS === "web" ? cores.sun : cores.brandLink}>
      {Platform.OS === "web" ? (
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>
            {t("tabs.inicio")}
          </NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ) : null}
      {ABAS.map(({ rota, rotulo }) => (
        <NativeTabs.Trigger key={rota} name={rota}>
          <NativeTabs.Trigger.Icon {...ICONES[rota]} />
          <NativeTabs.Trigger.Label>{rotulo}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
