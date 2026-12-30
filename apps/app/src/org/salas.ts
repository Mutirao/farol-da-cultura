// Nome da sala de conversa de um espaço do Decidim (`processo-7`), o mesmo do app Astro.
const TIPOS_SALA = { processes: "processo", assemblies: "assembleia" } as const;

export const salaDe = (tipo: keyof typeof TIPOS_SALA, id: string): string =>
  `${TIPOS_SALA[tipo]}-${id}`;
