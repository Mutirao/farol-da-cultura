import { useCallback, useEffect, useRef, useState } from "react";

// Cloudflare Turnstile no pedido de código: o Auth do base.mutirao.org.br exige o
// token (sem ele, 400 captcha_failed). Widget `conta-da-rede`, o mesmo de
// rede.soberania.digital/entrar. Sem pacote npm: o script da Cloudflare, com render
// explícito, e só a parte da API que o painel usa.

/** Sitekey de TESTE da Cloudflare: sempre passa. O Auth local usa o secret de teste. */
export const SITEKEY_TESTE = "1x00000000000000000000AA";

const configurada = (
  import.meta.env.VITE_TURNSTILE_SITEKEY as string | undefined
)?.trim();
if (!configurada && import.meta.env.DEV) {
  console.warn(
    "VITE_TURNSTILE_SITEKEY não configurada: usando a sitekey de teste da Cloudflare (sempre passa). O Auth de produção recusa o token dela.",
  );
}
/** Pública: vai no bundle. O secret fica só no Auth (GOTRUE_SECURITY_CAPTCHA_SECRET). */
export const turnstileSitekey = configurada || SITEKEY_TESTE;

export const SCRIPT_TURNSTILE =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export interface OpcoesTurnstile {
  sitekey: string;
  language?: string;
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "timeout-callback"?: () => void;
  "error-callback"?: (codigo: string) => void;
}

export interface Turnstile {
  render(elemento: HTMLElement, opcoes: OpcoesTurnstile): string | undefined;
  reset(widgetId?: string): void;
  remove(widgetId?: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let carregando: Promise<Turnstile> | null = null;

/** Injeta o script uma vez; se ele não carrega (rede, bloqueador), a próxima tela tenta de novo. */
export function carregarTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  carregando ??= new Promise<Turnstile>((resolver, rejeitar) => {
    const script = document.createElement("script");
    script.src = SCRIPT_TURNSTILE;
    script.async = true;
    script.onload = () =>
      window.turnstile
        ? resolver(window.turnstile)
        : rejeitar(new Error("Turnstile carregou sem window.turnstile"));
    script.onerror = () => {
      carregando = null;
      script.remove();
      rejeitar(new Error("não foi possível carregar o Turnstile"));
    };
    document.head.append(script);
  });
  return carregando;
}

/**
 * Widget num `<div ref={caixa}>`. `token` é null até a Cloudflare liberar, e de novo
 * depois de `renovar()`: o token é de uso único, renove depois de cada pedido.
 */
export function useTurnstile() {
  const caixa = useRef<HTMLDivElement>(null);
  const api = useRef<{ turnstile: Turnstile; id: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let ativo = true;
    carregarTurnstile().then(
      (turnstile) => {
        if (!ativo || !caixa.current) return;
        const id = turnstile.render(caixa.current, {
          sitekey: turnstileSitekey,
          language: "pt-br",
          callback: (novo) => {
            setToken(novo);
            setFalhou(false);
          },
          "expired-callback": () => setToken(null),
          "timeout-callback": () => setToken(null),
          "error-callback": () => {
            setToken(null);
            setFalhou(true);
          },
        });
        if (id) api.current = { turnstile, id };
      },
      () => {
        if (ativo) setFalhou(true);
      },
    );
    return () => {
      ativo = false;
      api.current?.turnstile.remove(api.current.id);
      api.current = null;
    };
  }, []);

  const renovar = useCallback(() => {
    setToken(null);
    api.current?.turnstile.reset(api.current.id);
  }, []);

  return { caixa, token, falhou, renovar };
}
