import {
  Button,
  ListSection,
  NativeUIProvider,
  Sheet,
  Toggle,
} from "@farol/ui-native";
import Constants from "expo-constants";
import { Redirect } from "expo-router";
import { useState } from "react";
import { useCores } from "../../agenda/cores";

const labels = {
  section: "Componentes nativos",
  toggle: "Receber notificações",
  open: "Abrir painel",
  sheet: "Painel de demonstração",
  close: "Fechar painel",
};

export default function DemoRoute() {
  // APP_VARIANT é consumida por app.config.ts, não pelo bundle JS do Metro.
  // A identidade resolvida do config mantém o guard fechado também em links diretos.
  // app.config.ts grava o mesmo id em ios.bundleIdentifier e android.package,
  // então o guard precisa checar o campo da plataforma em execução (bug encontrado
  // ao testar ao vivo no Android: ios.bundleIdentifier nunca é definido lá, então
  // o guard sempre falhava e redirecionava para /agenda mesmo em desenvolvimento).
  const resolvedIdentifier =
    Constants.expoConfig?.ios?.bundleIdentifier ??
    Constants.expoConfig?.android?.package;
  if (resolvedIdentifier !== "br.com.farol.cultura.dev") {
    return <Redirect href="/agenda" />;
  }
  return <DemoContent />;
}

function DemoContent() {
  const { brandLink } = useCores();
  const [enabled, setEnabled] = useState(false);
  const [presented, setPresented] = useState(false);
  return (
    <NativeUIProvider seedColor={brandLink}>
      <ListSection accessibilityLabel={labels.section}>
        <Toggle
          accessibilityLabel={labels.toggle}
          value={enabled}
          onValueChange={setEnabled}
        />
        <Button
          accessibilityLabel={labels.open}
          label={labels.open}
          onPress={() => setPresented(true)}
        />
        <Sheet
          accessibilityLabel={labels.sheet}
          isPresented={presented}
          onDismiss={() => setPresented(false)}
        >
          <NativeUIProvider seedColor={brandLink} matchContents>
            <Button
              accessibilityLabel={labels.close}
              label={labels.close}
              onPress={() => setPresented(false)}
            />
          </NativeUIProvider>
        </Sheet>
      </ListSection>
    </NativeUIProvider>
  );
}
