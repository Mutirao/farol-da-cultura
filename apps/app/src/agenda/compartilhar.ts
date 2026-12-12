import { t } from "@farol/i18n";
import { mensagemConvite } from "./convite";
import {
  type DataEvento,
  type Evento,
  type RotulosContagem,
  type RotulosDia,
  rotuloDataHora,
  rotuloDia,
  rotuloMaisDatas,
  urlConviteEvento,
} from "./dados";

/** "Hoje" / "Amanhã" nos rótulos de data, no idioma do app. */
export const rotulosDia = (): RotulosDia => ({
  hoje: t("agenda.hoje"),
  amanha: t("agenda.amanha"),
  ate: t("agenda.ate"),
});

export const rotulosMaisDatas = (): RotulosContagem => ({
  um: t("agenda.maisDataUm"),
  varios: (n) => t("agenda.maisDatas", { count: n }),
});

/** Do total de datas do evento no filtro: null se só há uma, senão "+N datas". */
export const maisDatasDoEvento = (datas: number): string | null =>
  rotuloMaisDatas(datas, rotulosMaisDatas());

export const rotuloDiaLocal = (iso: string, agora = new Date()) =>
  rotuloDia(iso, agora, rotulosDia());

/** Preço do cartão: "Gratuito", o texto informado pela fonte ou o aviso de consulta. */
export function rotuloPreco(
  data: Pick<DataEvento, "gratuito" | "preco"> | undefined,
) {
  if (data?.gratuito === true) return t("agenda.gratuito");
  return data?.preco ?? t("detalhe.semPreco");
}

/** Mensagem pronta do convite (quando, onde, quanto e o link), para WhatsApp e afins. */
export function conviteDoEvento(
  evento: Evento,
  data: DataEvento | undefined,
  sitesPorFonte: Record<string, string>,
): string {
  return mensagemConvite(t("detalhe.compartilharChamada"), [
    data
      ? t("detalhe.compartilharQuando", {
          quando: rotuloDataHora(data.inicio),
          nome: evento.nome,
        })
      : evento.nome,
    data?.espaco
      ? t("detalhe.compartilharLocal", { local: data.espaco.nome })
      : null,
    data
      ? t("detalhe.compartilharIngresso", { ingresso: rotuloPreco(data) })
      : null,
    urlConviteEvento(evento, sitesPorFonte, process.env.EXPO_PUBLIC_WEB_URL),
    t("detalhe.compartilharAssinatura"),
  ]);
}

/** Só o link (convite web ou fonte oficial), para "Copiar link". */
export function linkDoEvento(
  evento: Evento,
  sitesPorFonte: Record<string, string>,
) {
  return urlConviteEvento(
    evento,
    sitesPorFonte,
    process.env.EXPO_PUBLIC_WEB_URL,
  );
}
