// Rotas do app da Rede (ADR-0016). Esta pasta só entra no build com EXPO_PUBLIC_ORG=rede, para que
// nenhuma tela dela vire arquivo do build do Farol. Tela comum mora em src/app e é reexportada aqui.
export { default } from "../app/_layout";
