import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { supabase } from "./supabaseClient";

const elementoRoot = document.getElementById("root");
if (!elementoRoot) throw new Error("Elemento root ausente");

// Antes do roteamento do react-admin, espera o supabase-js terminar de
// inicializar (inclusive a sessão que vem no fragmento do link mágico).
// Sem isso o checkAuth inicial roda sem sessão e desloga na hora.
// Arrow function (não function declarada): só assim o TS preserva o tipo
// não nulo de elementoRoot dentro do fechamento.
const iniciar = async () => {
  if (supabase) await supabase.auth.getSession();
  createRoot(elementoRoot).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

void iniciar();
