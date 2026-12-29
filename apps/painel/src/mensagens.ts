// Mensagens do painel web: não depende de expo-localization.
export const m = {
  titulo: "Farol — curadoria",
  semConfiguracao:
    "VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY não configurados. Veja o README deste pacote para rodar e logar localmente.",
  menu: { curadoria: "Curadoria", operacao: "Operação" },
  recursos: {
    events: "Eventos coletados",
    sources: "Fontes de eventos",
    spaces: "Espaços",
    job_runs: "Execuções de jobs",
    exports: "Exportações",
  },
  campos: {
    id: "ID",
    slug: "Identificador",
    name: "Nome",
    kind: "Tipo",
    is_active: "Ativo",
    created_at: "Criado em",
    updated_at: "Atualizado em",
    normalized_name: "Nome normalizado",
    municipality: "Município",
    is_stale: "Desatualizado",
    last_synced_at: "Última sincronização",
    mapas_space_id: "ID do espaço no Mapas",
    job_type: "Tipo de job",
    status: "Status",
    owner: "Responsável",
    started_at: "Iniciado em",
    finished_at: "Finalizado em",
    counters: "Contadores",
    error: "Erro",
    row_count: "Linhas",
    checksum_sha256: "Checksum (SHA-256)",
    schema_version: "Versão do esquema",
    created_by: "Criado por",
    title: "Título",
    description: "Descrição",
    source_id: "Fonte",
    city: "Cidade",
    starts_at: "Início (Fortaleza)",
    ends_at: "Fim (Fortaleza)",
    venue_name: "Local",
    is_free: "Gratuito",
    collection_status: "Coleta",
    curation_status: "Curadoria",
    space_match_status: "Correspondência de espaço",
    export_status: "Exportação",
    mapas_import_status: "Importação no Mapas",
    version: "Versão",
    vinculo: "Vínculo institucional",
  },
  filtros: {
    titulo: "Buscar no título",
    inicioDe: "Início a partir de (Fortaleza)",
    inicioAte: "Início até (Fortaleza)",
    pending: "Pendente",
    approved: "Aprovado",
    rejected: "Rejeitado",
  },
  login: {
    titulo: "Farol — login do curador",
    instrucoes:
      "Entre com a sua conta da Rede, pelo telefone. Você recebe um código por WhatsApp ou SMS, como no login da Rede. Só entra quem já foi cadastrado como curador.",
    telefone: "Telefone da conta da Rede",
    telefoneExemplo: "(85) 90000-0000",
    telefoneInvalido: "Informe um celular com DDD, como (85) 90000-0000.",
    codigo: "Código recebido",
    enviar: "Enviar código",
    confirmar: "Confirmar código",
    reenviar: "Reenviar código",
    outroTelefone: "Usar outro telefone",
    captchaFalhou:
      "A verificação contra robôs (Cloudflare) não carregou. Confira a conexão, desative bloqueadores para esta página e recarregue; sem ela não dá para pedir o código.",
    solicitado: "Código enviado. Confira o WhatsApp ou o SMS.",
    falhaEnvio:
      "Não foi possível enviar o código. Confira se o telefone é o da sua conta em rede.soberania.digital e tente de novo.",
    invalido: "Código inválido ou expirado.",
    rateLimite:
      "Muitos pedidos de código. Se você já recebeu um, use-o; senão, espere um minuto e tente de novo.",
  },
  evento: {
    titulo: "Evento coletado",
    aprovar: "Aprovar",
    rejeitar: "Rejeitar",
    sobreInstancias:
      "Para consultar ou sincronizar eventos já publicados no Mapas Culturais, use Instâncias oficiais. Aprovar este evento não o envia ao Mapas nem o publica na agenda.",
    divergencia:
      "Version divergente: outra coleta ou curadoria mudou o evento; recarregue a página.",
    semCurador: "Operador sem vínculo de curador ativo.",
    falhaCuradoria: "Falha ao registrar a curadoria.",
    aprovado: "Evento aprovado.",
    rejeitado: "Evento rejeitado.",
    vinculoIndisponivel: "Vínculo indisponível",
    incorporacaoTitulo: "Registrar incorporação",
    incorporacaoInstancia: "Instância de destino",
    incorporacaoMapasId: "ID do registro no Mapas",
    incorporacaoRegistrar: "Registrar incorporação",
    incorporacaoRegistrada:
      'Incorporação registrada. Fica "registrada" até a conferência pela API da instância.',
    vinculoConfirmado:
      "O vínculo já foi confirmado nesse destino e não pode ser alterado.",
    falhaIncorporacao: "Falha ao registrar a incorporação.",
  },
  instancias: {
    titulo: "Instâncias oficiais",
    instrucao:
      "Consulte os eventos publicados na fonte oficial sem alterar a agenda do Farol.",
    buscar: "Buscar eventos",
    buscando: "Buscando eventos…",
    sincronizar: "Sincronizar agenda",
    sincronizando: "Sincronizando…",

    carregando: "Carregando instâncias…",
    tentar: "Tentar novamente",
    semInstancias: "Nenhuma instância oficial configurada.",
    abrirSite: "Abrir site oficial",
    inativa:
      "Fonte cadastrada, ainda não ativada: a busca só lê a instância e a sincronização fica bloqueada até a ativação.",
    desativada:
      "Sincronização pelo painel desativada neste ambiente. A busca continua disponível.",
    previa: "Prévia da consulta",
    periodo: (de: string, ate: string) =>
      `De ${de} a ${ate} (horário da instância)`,
    totais: (eventos: number, datas: number) =>
      `${eventos} ${eventos === 1 ? "evento" : "eventos"} · ${datas} ${datas === 1 ? "ocorrência" : "ocorrências"}`,
    contarOcorrencias: (n: number) =>
      `${n} ${n === 1 ? "ocorrência" : "ocorrências"}`,
    procedencias: (lista: { nome: string | null; eventos: number }[]) =>
      `Publicado por: ${lista.map(({ nome, eventos }) => `${nome ?? "sem rótulo"} (${eventos})`).join(", ")}`,
    destacados: (n: number) =>
      `${n} ${n === 1 ? "em destaque" : "em destaque"} (selo do parceiro)`,
    amostra: (n: number) =>
      `A prévia mostra os primeiros ${n} eventos. A sincronização abrange todo o período consultado.`,
    rejeitadas: (n: number) =>
      `Linhas excluídas da prévia (inválidas, repetidas ou fora do período): ${n}. Não é possível sincronizar com uma resposta incompleta.`,
    semEventos:
      "A instância não retornou eventos válidos neste período. Nenhum dado foi alterado.",
    confirmarTitulo: "Sincronizar a agenda do Farol?",
    impacto: (nome: string) =>
      `A agenda pública do Farol será atualizada com os eventos de ${nome} no período consultado. Datas que não constam mais na fonte podem sair da agenda. Nenhum dado será enviado ao Mapas Culturais.`,
    cancelar: "Cancelar",
    confirmar: "Confirmar sincronização",
    resultado: (
      novos: number,
      alterados: number,
      novasDatas: number,
      datasAlteradas: number,
      removidas: number,
    ) =>
      `Agenda sincronizada. Eventos: ${novos} novos, ${alterados} atualizados. Datas: ${novasDatas} novas, ${datasAlteradas} atualizadas, ${removidas} removidas.`,
    erros: {
      sessao_necessaria:
        "Sua sessão não está ativa. Entre novamente no painel.",
      curador_necessario:
        "Esta operação exige uma sessão com curadoria ativa. Se a sessão expirou, entre novamente.",
      painel_indisponivel:
        "O serviço de instâncias está indisponível. Verifique se a função está configurada ou tente novamente.",
      instancia_indisponivel:
        "A instância não respondeu com uma agenda válida. Tente buscar novamente.",
      importacao_recusada:
        "Não foi possível confirmar a sincronização. Consulte a agenda antes de tentar novamente.",
      sincronizacao_desativada:
        "Sincronização pelo painel desativada neste ambiente.",
      instancia_inativa:
        "Esta fonte ainda não foi ativada para sincronizar a agenda.",
      previa_desatualizada:
        "Os dados da instância mudaram. Busque os eventos novamente antes de sincronizar.",
      agenda_alterada:
        "Outra sincronização atualizou a agenda. Busque os eventos novamente antes de sincronizar.",
      lote_inseguro:
        "A resposta não cobre o período com dados válidos. Sincronização bloqueada.",
      pedido_invalido: "A operação solicitada não está disponível.",
    },
  },
  exportar: {
    csv: "Exportar CSV Mapas (29 col.)",
    json: "JSON de aprovados",
    csvCurto: "CSV Mapas",
    jsonCurto: "JSON",
    gerada: "Exportação JSON gerada.",
    geradaMapas: (n: number, id: number) =>
      `Lote #${id} gerado com ${n} evento(s) no CSV compatível com o Mapas Culturais (exportar não publica na agenda).`,
    semElegiveis:
      "Nenhum evento aprovado e ainda não exportado na versão atual.",
    falha: "Falha ao gerar a exportação.",
    baixarHistorico: "Baixar CSV armazenado",
    baixado: "CSV armazenado baixado.",
    falhaDownload: "Não foi possível baixar o CSV desta exportação.",
  },
  cobertura: {
    titulo: "Cobertura por fonte",
    instrucao:
      "Resumo das últimas execuções de coleta por fonte, só leitura — nada aqui aprova, exporta ou sincroniza.",
    carregando: "Carregando execuções…",
    erro: "Não foi possível carregar as execuções agora.",
    tentar: "Tentar novamente",
    semExecucoes: "Nenhuma execução registrada ainda.",
    status: {
      running: "Em execução",
      succeeded: "Sucesso",
      partial: "Parcial",
      failed: "Falha",
      skipped: "Pulado",
    },
    ultimaExecucao: (quando: string) => `Última execução: ${quando}`,
    ultimoErro: (quando: string) => `Último erro (${quando})`,
  },
  carnaval: {
    titulo: "Painel do Carnaval",
    instrucao:
      "Indicadores agregados e anônimos (LGPD) de QR codes, convites, rotas, avaliações e buscas sem resultado, além da publicação de avisos oficiais.",
    carregando: "Carregando indicadores do Carnaval…",
    erro: "Não foi possível carregar o painel do Carnaval agora.",
    tentar: "Tentar novamente",
    atualizar: "Atualizar",
    baixarBoletim: "Baixar boletim CSV",
    periodo1: "Últimas 24 h",
    periodo7: "Últimos 7 dias",
    periodo30: "Últimos 30 dias",
    qr: (n: number) => `QR codes lidos: ${n}`,
    convite: (n: number) => `Convites abertos: ${n}`,
    rota: (n: number) => `Rotas consultadas: ${n}`,
    avaliacoes: (n: number, media: number | null) =>
      media !== null ? `Avaliações: ${n} (média ${media})` : `Avaliações: ${n}`,
    avisosAtivos: (n: number) => `Avisos ativos: ${n}`,
    porPoloTitulo: "Uso por polo",
    semUsoPolo: "Nenhum registro de uso neste período.",
    buscasTitulo: "Buscas sem resultado (escuta do público)",
    semBuscas: "Nenhuma busca sem resultado registrada neste período.",
    avaliacoesTemaTitulo: "Avaliações por tema",
    semAvaliacoes: "Nenhuma avaliação registrada neste período.",
    avisosTitulo: "Avisos públicos (área de avisos do app)",
    avisoTipo: "Tipo",
    avisoPolo: "Polo (opcional)",
    avisoTitulo: "Título do aviso",
    avisoMensagem: "Mensagem",
    avisoPublicar: "Publicar aviso",
    avisoPublicado: "Aviso publicado na área de avisos do app.",
    avisoErro: "Não foi possível publicar o aviso. Confira título e mensagem.",
    avisoEncerrar: "Encerrar",
    avisoEncerrarTexto:
      "Encerrar este aviso? Ele sai imediatamente da área de avisos do app.",
    avisoEncerrarConfirmar: "Encerrar aviso",
    avisoEncerrarCancelar: "Cancelar",
    avisoEncerrado: "Aviso encerrado.",
    semAvisosAtivos: "Nenhum aviso ativo no momento.",
    tiposAviso: {
      geral: "Comunicado",
      alteracao: "Alteração",
      cancelamento: "Cancelamento",
      transporte: "Transporte",
    },
    colunas: {
      polo: "Polo",
      qr: "QR",
      convite: "Convite",
      rota: "Rota",
      total: "Total",
      termo: "Termo buscado",
      tema: "Tema",
    },
  },
} as const;

export const formatoData = { timeZone: "America/Fortaleza" };
