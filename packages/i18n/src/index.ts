import { getLocales } from "expo-localization";
import i18next from "i18next";

export const resources = {
  "pt-BR": {
    translation: {
      splash: {
        tagline: "Tudo o que acontece num lugar só.",
        entrar: "Entrar",
      },
      home: {
        hoje: "Hoje",
        emBreve: "Começa em breve",
        fimDeSemana: "Fim de semana",
        gratis: "Gratuito",
        ate2km: "Até 2 km",
        pertoDe: "Perto de",
        pertoDeVoce: "Perto de você",
        localizacaoAcao: "Atualizar minha localização",
        ativarLocalizacao: "Ativar localização para ver por perto",
        buscarPlaceholder: "Buscar evento, espaço ou cidade",
        filtrosAcao: "Abrir filtros",
        avisosAcao: "Ver avisos oficiais da programação",
        hojeAmanhaPerto: "Hoje e amanhã por perto",
        hojeAmanha: "Hoje e amanhã",
        nesteFimDeSemana: "Neste fim de semana",
        verTudo: "Ver tudo",
        verTudoAcao: "Ver tudo em {{secao}}",
        semEventosHoje: "Sem eventos próximos hoje e amanhã.",
        semEventosFimDeSemana: "Sem eventos para o próximo fim de semana.",
        naSuaAgenda: "Na sua agenda",
        semFavoritos:
          "Salve eventos nos favoritos para montar sua agenda aqui.",
        verAgenda: "Ver agenda completa",
      },
      tabs: {
        inicio: "Início",
        agenda: "Agenda",
        mapa: "Mapa",
        favoritos: "Favoritos",
        conta: "Perfil",
        emBreve: "Em breve.",
      },
      agenda: {
        titulo: "Agenda cultural",
        busca: "Buscar evento, espaço ou cidade",
        filtros: "Filtrar programação",
        ordenarPerto: "Ordenar: mais perto",
        ordemData: "Ordenar: data",
        fimDeSemana: "Fim de semana",
        limpar: "Limpar",
        verEventos: "Ver {{count}} eventos",
        verEventoUm: "Ver 1 evento",
        maisDataUm: "+1 data",
        maisDatas: "+{{count}} datas",
        filtrosTitulo: "Filtros",
        filtrosAcaoContagem: "Filtros, {{count}} ativos",
        quando: "Quando",
        preco: "Preço",
        qualquerPreco: "Qualquer valor",
        distanciaSemLocalizacao:
          "Para filtrar por distância, permita o acesso à localização.",
        limparCampoBusca: "Limpar busca",
        proximos: "Próximos eventos",
        hojeAmanha: "Hoje e amanhã",
        hoje: "Hoje",
        amanha: "Amanhã",
        ate: "Até",
        semana: "Próximos 7 dias",
        mes: "Próximos 30 dias",
        filtrosAtivos: "Filtros ativos: {{resumo}}",
        avisoFonteAtualizada:
          "Programação sincronizada da fonte oficial (Mapas Culturais) em {{quando}}; alterações dependem da atualização oficial.",
        avisoFonteOficial:
          "Programação sincronizada da fonte oficial (Mapas Culturais); alterações dependem da atualização oficial.",
        categoria: "Linguagem cultural",
        distancia: "Distância",
        qualquerDistancia: "Qualquer distância",
        ate2km: "Até 2 km",
        ate5km: "Até 5 km",
        ate10km: "Até 10 km",
        removerFiltro: "Remover filtro {{nome}}",
        gratuito: "Gratuito",
        pago: "Pago",
        municipio: "Município",
        todosMunicipios: "Todos os municípios",
        fonte: "Fonte",
        todaFonte: "Todas as fontes",
        procedencia: "Publicado por",
        // Distinto de "fonte" (instância): este é o filtro de quem publicou dentro dela.
        todaProcedencia: "Todos os publicadores",
        destaque: "Destaque",
        todosDestaque: "Todos os eventos",
        emDestaque: "Destaques",
        acessibilidade: "Acessibilidade do espaço",
        todaAcessibilidade: "Todos os recursos",
        resultados: "{{count}} eventos encontrados",
        resultadoUm: "1 evento encontrado",
        carregando: "Carregando programação…",
        atualizar: "Atualizar programação",
        erro: "Não foi possível carregar a programação. Verifique a conexão e tente novamente.",
        semConfiguracao:
          "A conexão com a agenda ainda não está configurada neste app.",
        semOrganizacao:
          "A organização deste app não está cadastrada na agenda. Nenhum evento será mostrado até o cadastro ser corrigido.",
        vazio:
          "Nenhum evento com esses filtros. Tente outro período ou limpe os filtros.",
        abrir: "Ver detalhes de {{nome}}",
        dados: "Programação: instâncias oficiais do Mapas Culturais",
      },
      detalhe: {
        titulo: "Evento",
        espacoTitulo: "Espaço cultural",
        programacao: "Datas e locais",
        descricao: "Sobre o evento",
        semDescricao: "A organização não informou uma descrição.",
        semEspaco: "Local não informado",
        semEndereco: "Endereço não informado",
        semPreco: "Consulte o valor com a organização",
        classificacao: "Classificação: {{valor}}",
        fim: "Até {{data}}",
        favoritar: "Salvar nos favoritos",
        desfavoritar: "Remover dos favoritos",
        compartilhar: "Compartilhar evento",
        compartilharChamada: "Bora? Olha esse evento:",
        compartilharQuando: "{{quando}} — {{nome}}",
        compartilharLocal: "Local: {{local}}",
        compartilharIngresso: "Ingresso: {{ingresso}}",
        fonte: "Ver na fonte original",
        publicadoPor: "Publicado por {{quem}}",
        abrirEspaco: "Conhecer {{nome}}",
        naoEncontrado:
          "Este evento não está mais disponível na programação carregada.",
        semDatas: "Sem novas datas na programação atual.",
        voltar: "Voltar à agenda",
        mapa: "Abrir localização no mapa",
        comoChegar: "Como chegar até {{nome}}",
        rotasTitulo: "Como chegar",
        rotaPe: "A pé",
        rotaOnibus: "Transporte público",
        rotaBicicleta: "Bicicleta",
        rotaCarro: "Carro",
        copiarEndereco: "Copiar endereço",
        acaoFavoritar: "Salvar",
        acaoSalvo: "Salvo",
        acaoComoChegar: "Como chegar",
        acaoChamar: "Chamar amigos",
        acessibilidadeTitulo: "Acessibilidade",
        chipDuracao: "{{valor}} de duração",
        inicioHora: "Início {{hora}}",
        duracao: "Duração {{valor}}",
        ateHora: "até {{hora}}",
        distanciaDeVoce: "{{distancia}} de você",
        ingressosTitulo: "Entrada e ingressos",
        ondeComprar: "Onde comprar",
        ondeComprarTexto:
          "Valores, lotes e canais de venda ficam na página oficial do evento.",
        comoQuerChegar: "Como quer chegar lá?",
        rotasAviso:
          "Cada opção abre a rota no Google Maps, já com o endereço do evento.",
        planejarIdaVolta: "Use para planejar a ida e a volta.",
        fimPrevisto: "Fim previsto {{hora}}",
        chamarTitulo: "Chamar alguém para ir",
        mensagemEditavel: "Mensagem (dá para editar)",
        ouEnviarPor: "Enviar por",
        canalWhatsapp: "WhatsApp",
        canalCopiarLink: "Copiar link",
        canalMais: "Mais",
        linkCopiado: "Link copiado.",
        enderecoCopiadoRotulo: "Endereço copiado",
        fechar: "Fechar",
        avisoUltimoOnibus:
          "Horário oficial de reforço e último ônibus por polo ainda indisponível para este evento; confira o trajeto de volta antes de sair.",
        compartilharAssinatura: "Programação oficial no Farol da Cultura",
        avaliacaoTitulo: "Avalie este evento",
        avaliacaoIntro:
          "Sua resposta é anônima e ajuda a melhorar a programação, o transporte e a segurança.",
        avaliacaoNota: "Nota {{nota}} de 5",
        avaliacaoTema: "O que mais pesou na experiência? (opcional)",
        avaliacaoTema_programacao: "Programação",
        avaliacaoTema_acesso_transporte: "Acesso e transporte",
        avaliacaoTema_seguranca: "Segurança",
        avaliacaoTema_informacao: "Informação",
        avaliacaoTema_estrutura: "Estrutura",
        avaliacaoConsentimento:
          "Concordo em enviar esta avaliação anônima para fins de melhoria da programação cultural (LGPD).",
        avaliacaoEnviar: "Enviar avaliação",
        avaliacaoEnviada: "Avaliação anônima enviada. Obrigado por participar!",
        avaliacaoErro:
          "Não foi possível enviar a avaliação agora. Tente novamente.",
        semCoordenadas:
          "A organização não informou a localização deste espaço.",
        semRecursos: "Recursos de acessibilidade não informados",
        falhaLink: "Não foi possível abrir o link. Tente novamente.",
      },
      avisos: {
        titulo: "Avisos oficiais",
        subtitulo:
          "Comunicados da operação sobre mudanças de horário, transporte e polos.",
        limitacaoOficial:
          "A agenda principal reflete a sincronização com o Mapas Culturais; avisos aqui complementam comunicados oficiais.",
        carregando: "Carregando avisos…",
        vazio: "Nenhum aviso ativo no momento.",
        erro: "Não foi possível carregar os avisos agora.",
        atualizar: "Tentar novamente",
        tipo_geral: "Comunicado",
        tipo_alteracao: "Alteração",
        tipo_cancelamento: "Cancelamento",
        tipo_transporte: "Transporte",
        polo: "Polo: {{polo}}",
        publicadoEm: "Publicado em {{data}}",
      },
      favoritos: {
        titulo: "Seus favoritos",
        subtitulo: "Salvos somente neste aparelho",
        vazio: "Salve um evento na agenda para encontrá-lo aqui.",
        semProximos:
          "Seus eventos salvos não têm novas datas na programação atual.",
        erroLeitura:
          "Não foi possível ler os favoritos. O arquivo foi preservado para não perder seus dados.",
        erroEscrita:
          "Não foi possível salvar. Seus favoritos anteriores foram mantidos; tente novamente.",
        indisponiveis:
          "{{count}} favoritos não estão mais na programação atual. Eles continuam salvos.",
      },
      mapa: {
        titulo: "Espaços e eventos",
        aviso:
          "Nesta versão, o mapa abre no aplicativo de mapas do aparelho. O mapa dentro do Farol ainda depende da configuração do Google Maps.",
        vazio: "Nenhum espaço com localização na programação atual.",
        programacao: "{{count}} eventos neste espaço",
        programacaoUm: "1 evento neste espaço",
        resultados: "{{count}} espaços com eventos",
        resultadoUm: "1 espaço com eventos",
        verEspacos: "Ver {{count}} espaços",
        verEspacoUm: "Ver 1 espaço",
      },
      // Rótulo visível e, em "...Acao", o que o leitor de tela anuncia.
      conta: {
        baixarApp: "Baixar o aplicativo",
        lojaGooglePlay: "Google Play",
        lojaApple: "App Store",
        secao: "Informações",
        avisos: "Avisos da programação",
        avisosAcao: "Abrir a tela de avisos oficiais da programação",
        termos: "Termos de Uso",
        termosAcao: "Abrir os Termos de Uso no navegador",
        privacidade: "Política de Privacidade",
        privacidadeAcao: "Abrir a Política de Privacidade no navegador",
        sobre: "Sobre o app",
        sobreAcao: "Abrir a tela Sobre o app",
      },
      naoEncontrada: {
        titulo: "Página não encontrada",
        texto:
          "Este endereço não existe no Farol da Cultura. O link pode ter sido digitado errado ou ser antigo.",
        inicio: "Ir para o início",
      },
      sobre: {
        titulo: "Sobre o app",
        nome: "Farol da Cultura",
        versao: "Versão {{versao}}",
        descricao:
          "O Farol da Cultura reúne a agenda de eventos culturais do Ceará e de instâncias parceiras do Mapas Culturais.",
        fonte:
          "A programação vem de instâncias oficiais do Mapas Culturais, como o Mapa Cultural do Ceará, da Secretaria da Cultura do Estado, e a Rede das Artes, da Funarte.",
        licenca: "É software livre, sob a licença AGPL-3.0.",
      },
      // Daqui em diante, as telas do app da organização (apps/app/src/app-<org>, ADR-0016). O
      // rótulo das abas vem do contrato em packages/tokens/org/<id>.json.
      sessao: {
        entrar: "Entrar",
        sair: "Sair",
        naoSaiu:
          "Não foi possível sair agora: você continua com a conta aberta neste aparelho. Confira a conexão e tente de novo.",
      },
      entrada: {
        titulo: "Uma conta para a rede toda",
        texto:
          "Entre com a sua conta da rede (a mesma do Decide) para se mapear no Mapas, participar das discussões e conversar.",
        minhaRede: "Abrir Minha Rede",
        participar: "Ver os espaços para participar",
        agenda: "Próximos eventos",
        agendaIndisponivel: "Agenda indisponível no momento.",
        agendaVazia: "Nenhum evento próximo.",
        // O crédito da fonte: "Agenda cultural do" e, em seguida, o link com o nome dela.
        agendaFonte: "Agenda cultural do",
        agendaFonteLink: "Farol.",
      },
      agora: {
        sobre:
          "O que está acontecendo e o que vem nos próximos 60 dias, só em ordem de data.",
        carregando: "Lendo a linha do tempo…",
        erro: "Não foi possível ler a linha do tempo agora. Tente de novo em instantes.",
        vazia: "Nada marcado por enquanto.",
        agora: "Acontecendo agora",
        tipo_evento: "Evento",
        tipo_reuniao: "Reunião",
        tipo_processo: "Processo participativo aberto",
        tipo_boletim: "Boletim",
        "tipo_ao-vivo": "No ar",
        indisponivel_agenda: "Agenda indisponível no momento.",
        indisponivel_decidim: "Decide indisponível no momento.",
        indisponivel_listmonk: "Boletins indisponíveis no momento.",
        indisponivel_mucua: "Canais ao vivo indisponíveis no momento.",
        hoje: "Hoje, {{dia}}",
        noArDesde: "No ar desde {{hora}}",
        ateDia: "Até {{dia}}",
        mesmoDia: "{{inicio}} às {{fim}}",
        outroDia: "{{inicio}} até {{dia}}, {{fim}}",
      },
      territorio: {
        organizacoes: "Organizações e núcleos",
        carregando: "Lendo o Mapas…",
        erro: "Organizações indisponíveis no momento.",
        vazia: "Nenhuma organização ou núcleo no mapa por enquanto.",
        espacos: "Espaços com programação",
        noMapa: "Ver no mapa",
      },
      conversar: {
        carregando: "Abrindo a conversa…",
        escolha: "Escolha um espaço em Participar para conversar.",
        naoAberto: "Esta sala não é de um espaço público aberto.",
        decidimFora:
          "Não foi possível ler o Decide agora. Tente de novo em instantes.",
        verEspacos: "Ver espaços",
        salaDe: "Sala de {{titulo}}",
        fora: "Entre com a sua conta da rede para conversar.",
      },
      participar: {
        sobre:
          "Propostas, debates e reuniões acontecem no Decide. Os botões abrem o formulário lá, já com a sua conta da rede.",
        abrirDecide: "Abrir o Decide",
        fora: "Você ainda não entrou no app. Entrar antes evita pedir a senha no Decide.",
        carregando: "Lendo o Decide…",
        erro: "Não foi possível ler o Decide agora. Tente de novo em instantes.",
        conversar: "Conversar",
        debates: "Debates abertos",
        reunioes: "Próximas reuniões",
        novo_proposals: "Nova proposta",
        novo_debates: "Novo debate",
        novo_meetings: "Nova reunião",
        processos: "Processos participativos",
        semProcessos: "Nenhum processo aberto agora.",
        assembleias: "Assembleias",
        semAssembleias: "Nenhuma assembleia aberta agora.",
      },
      minhaRede: {
        fora: "Entre com a sua conta da rede para ver o seu perfil e abrir o Mapas já com ela.",
        entrouComo: "Você entrou como",
        mapas: "Seu agente no Mapas",
        primeiroAcesso:
          "No primeiro acesso ao Mapas pela conta da rede, o Mapas cria o seu agente (perfil) com o seu nome. Depois disso você sempre entra no mesmo agente.",
        contaAntiga:
          "Se você já tinha conta com senha no Mapas, entre nela uma vez com a senha e clique em “Vincular conta do Decide” no painel. Depois disso os botões abaixo entram direto.",
        semSenha:
          "Os botões abrem o Mapas já com a sua conta da rede, sem senha nova.",
        conta: "Avisos, termos e privacidade",
        perfil: "Completar perfil",
        perfilDica: "No painel, abra “Meu perfil” e edite.",
        organizacao: "Criar organização",
        organizacaoDica: "Organizações são agentes coletivos.",
        evento: "Criar evento",
      },
      offline: {
        titulo: "Sem conexão",
        cabecalho: "Você está sem conexão",
        texto:
          "Este app precisa de internet para mostrar o seu perfil, os espaços de participação e as conversas. Nada disso fica guardado no aparelho.",
        tentar: "Tentar de novo",
        nota: "Quando a conexão voltar, toque em “Tentar de novo”.",
      },
    },
  },
} as const;

type Textos = (typeof resources)["pt-BR"]["translation"];

/** Textos que citam a marca, por organização do kit (EXPO_PUBLIC_ORG); o resto é comum. */
export const textosPorOrg: Record<
  string,
  { [Grupo in keyof Textos]?: { [Chave in keyof Textos[Grupo]]?: string } }
> = {
  rede: {
    detalhe: {
      compartilharAssinatura:
        "Programação oficial na agenda da Rede pela Soberania Digital",
    },
    mapa: {
      aviso:
        "Nesta versão, o mapa abre no aplicativo de mapas do aparelho. O mapa dentro do app ainda depende da configuração do Google Maps.",
    },
    naoEncontrada: {
      texto:
        "Este endereço não existe na agenda da Rede pela Soberania Digital. O link pode ter sido digitado errado ou ser antigo.",
    },
    sobre: {
      nome: "Rede pela Soberania Digital",
      descricao:
        "Este app reúne os eventos e espaços culturais da Rede pela Soberania Digital, publicados em instâncias do Mapas Culturais.",
      fonte: "A programação vem de instâncias oficiais do Mapas Culturais.",
    },
    offline: {
      texto:
        "O app da Rede precisa de internet para mostrar o seu perfil, os espaços de participação e as conversas. Nada disso fica guardado no aparelho.",
    },
  },
};

const i18n = i18next.createInstance();
// F0: só pt-BR. Outros idiomas do aparelho usam o mesmo fallback.
i18n.init({
  resources,
  lng: getLocales()[0]?.languageTag ?? "pt-BR",
  supportedLngs: ["pt-BR"],
  fallbackLng: "pt-BR",
  initAsync: false,
  interpolation: { escapeValue: false },
});
const textosDaOrg = textosPorOrg[process.env.EXPO_PUBLIC_ORG ?? ""];
if (textosDaOrg)
  i18n.addResourceBundle("pt-BR", "translation", textosDaOrg, true, true);
// Todas as chaves "grupo.texto" que existem em resources.
type Chave = {
  [Grupo in keyof Textos]: `${Grupo}.${keyof Textos[Grupo] & string}`;
}[keyof Textos];

export const t = (key: Chave, valores?: Record<string, string | number>) =>
  i18n.t(key, { ...valores });
export default i18n;
