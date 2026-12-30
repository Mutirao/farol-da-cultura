// Rotas de servidor do app da Rede. A organização é fixada aqui, em código que só entra no build
// do app da Rede (as API routes de src/app-rede), e não no ambiente em que o servidor sobe.
import { rotasDaOrg } from "./rotas";

export const {
  login,
  callback,
  logout,
  sessaoAtual,
  espacos,
  xmppToken,
  agenda,
  agora,
  territorio,
} = rotasDaOrg("rede");
