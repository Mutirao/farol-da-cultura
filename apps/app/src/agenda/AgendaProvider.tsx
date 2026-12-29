import { t } from "@farol/i18n";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert } from "react-native";
import {
  agruparSeries,
  alternarFavoritoEvento,
  buscarAgenda,
  buscarAtualizadaEm,
  buscarInstanciasPublicas,
  type Evento,
  type EventoSerie,
  type Filtros,
  filtrosIniciais,
  INSTANCIAS_PADRAO,
  membrosDe,
} from "./dados";
import type { Coordenada } from "./distancia";
import { lerFavoritos, salvarFavoritos } from "./favoritos";
import { localizacaoConhecida, pedirLocalizacao } from "./localizacao";

function useAgendaState() {
  const [registros, setRegistros] = useState<Evento[]>([]);
  const [atualizadaEm, setAtualizadaEm] = useState<Date | null>(null);
  const [sitesPorFonte, setSitesPorFonte] =
    useState<Record<string, string>>(INSTANCIAS_PADRAO);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const requisicao = useRef<AbortController | null>(null);
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [favoritosProntos, setFavoritosProntos] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const gravando = useRef(false);

  const recarregar = useCallback(async () => {
    requisicao.current?.abort();
    const controller = new AbortController();
    requisicao.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30_000);
    setCarregando(true);
    setErro(null);
    try {
      const [dados, instancias, atualizada] = await Promise.all([
        buscarAgenda(
          process.env.EXPO_PUBLIC_SUPABASE_URL,
          process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
          controller.signal,
        ),
        buscarInstanciasPublicas(
          process.env.EXPO_PUBLIC_SUPABASE_URL,
          process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
          controller.signal,
        ).catch(() => INSTANCIAS_PADRAO),
        buscarAtualizadaEm(
          process.env.EXPO_PUBLIC_SUPABASE_URL,
          process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
          controller.signal,
        ),
      ]);
      if (requisicao.current === controller) {
        setRegistros(dados);
        setSitesPorFonte(instancias);
        setAtualizadaEm(atualizada);
      }
    } catch (e) {
      if (requisicao.current === controller)
        setErro(
          e instanceof Error && e.message === "configuracao"
            ? t("agenda.semConfiguracao")
            : e instanceof Error && e.message === "organizacao"
              ? t("agenda.semOrganizacao")
              : t("agenda.erro"),
        );
    } finally {
      clearTimeout(timeout);
      if (requisicao.current === controller) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void recarregar();
    return () => {
      requisicao.current?.abort();
      requisicao.current = null;
    };
  }, [recarregar]);

  useEffect(() => {
    let ativo = true;
    async function ler() {
      try {
        const dados = await lerFavoritos();
        if (ativo) {
          setFavoritos(dados);
          setFavoritosProntos(true);
        }
      } catch {
        // Nunca substitui um arquivo ilegível por uma lista vazia.
        if (ativo)
          Alert.alert(t("favoritos.titulo"), t("favoritos.erroLeitura"));
      }
    }
    void ler();
    return () => {
      ativo = false;
    };
  }, []);

  // Filtros, origem e ordenação valem para a Agenda e para o Mapa (R1).
  const [filtros, setFiltros] = useState<Filtros>(filtrosIniciais);
  const [origem, setOrigem] = useState<Coordenada | null>(localizacaoConhecida);
  const [perto, setPerto] = useState(false);

  /** Gesto do usuário: lê a posição de novo; true quando há origem para filtrar/ordenar. */
  async function obterLocalizacao() {
    const coordenada = await pedirLocalizacao();
    setOrigem(coordenada ?? localizacaoConhecida());
    return coordenada !== null;
  }
  async function alternarPerto() {
    if (perto) {
      setPerto(false);
      return;
    }
    if (await obterLocalizacao()) setPerto(true);
  }
  /**
   * Ao ganhar foco, confere se a origem ainda vale; vencida, remove o que dependia
   * dela em vez de seguir mostrando "perto" de onde a pessoa estava.
   */
  const conferirOrigem = useCallback(() => {
    const atual = localizacaoConhecida();
    setOrigem(atual);
    if (atual) return;
    setPerto(false);
    setFiltros((f) =>
      f.distanciaKm === null ? f : { ...f, distanciaKm: null },
    );
  }, []);
  const limparFiltros = useCallback(() => {
    setFiltros(filtrosIniciais);
    setPerto(false);
  }, []);

  // Um evento por série (a fonte cria um registro por data); qualquer id de registro resolve.
  const eventos = useMemo<EventoSerie[]>(
    () => agruparSeries(registros),
    [registros],
  );
  const porIdDeRegistro = useMemo(() => {
    const mapa = new Map<number, EventoSerie>();
    for (const evento of eventos)
      for (const membro of membrosDe(evento)) mapa.set(membro.id, evento);
    return mapa;
  }, [eventos]);
  const eventoPorId = useCallback(
    (id: number) => porIdDeRegistro.get(id),
    [porIdDeRegistro],
  );

  async function favoritarEvento(evento: Evento) {
    if (!favoritosProntos || gravando.current) return;
    gravando.current = true;
    setSalvando(true);
    try {
      const proximos = alternarFavoritoEvento(favoritos, evento);
      await salvarFavoritos(proximos);
      setFavoritos(proximos);
    } catch {
      Alert.alert(t("favoritos.titulo"), t("favoritos.erroEscrita"));
    } finally {
      gravando.current = false;
      setSalvando(false);
    }
  }
  return {
    eventos,
    eventoPorId,
    sitesPorFonte,
    atualizadaEm,
    carregando,
    erro,
    recarregar,
    favoritos,
    favoritarEvento,
    favoritosProntos,
    salvando,
    filtros,
    setFiltros,
    origem,
    setOrigem,
    obterLocalizacao,
    perto,
    setPerto,
    alternarPerto,
    conferirOrigem,
    limparFiltros,
  };
}

const Contexto = createContext<ReturnType<typeof useAgendaState> | null>(null);
export function AgendaProvider({ children }: { children: ReactNode }) {
  return (
    <Contexto.Provider value={useAgendaState()}>{children}</Contexto.Provider>
  );
}
export function useAgenda() {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error("AgendaProvider ausente");
  return contexto;
}
