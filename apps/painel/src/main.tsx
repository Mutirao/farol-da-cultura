import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { supabase } from "./supabaseClient";

const root = document.getElementById("root");
if (!root) throw new Error("Elemento root ausente");

// Antes do roteamento do react-admin, espera o supabase-js terminar de
// inicializar (inclusive a sessão que vem no fragmento do link mágico).
// Sem isso o checkAuth inicial roda sem sessão e desloga na hora.
async function iniciar() {
  if (supabase) await supabase.auth.getSession();
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void iniciar();
