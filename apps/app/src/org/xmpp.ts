// Endereço público do XMPP da rede (ejabberd em xmpp.caicara.dev). Só o que o navegador precisa
// para abrir a sala; a chave XMPP_JWT_KEY e o token ficam no servidor (src/servidor/xmpp.ts).
const DOMINIO = "xmpp.caicara.dev";

export const XMPP_MUC = `salas.${DOMINIO}`;
export const XMPP_WS_URL = `wss://${DOMINIO}/ws`;

export const jidDaSala = (sala: string): string => `${sala}@${XMPP_MUC}`;
