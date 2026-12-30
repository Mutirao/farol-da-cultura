// Rotas do app da Rede (ADR-0017). Esta pasta só entra no build com EXPO_PUBLIC_ORG=rede e
// EXPO_PUBLIC_SUPERFICIE=app, para que nenhuma tela dela vire arquivo do build do Farol nem da
// agenda da Rede. Tela comum mora em src/app e é reexportada aqui.
import RootLayout from "../app/_layout";
import { SessaoProvider } from "../org/sessao";

export default function LayoutDoApp() {
  return (
    <SessaoProvider>
      <RootLayout />
    </SessaoProvider>
  );
}
