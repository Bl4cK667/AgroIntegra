// Padrão visual do AgroIntegra (o mesmo do painel web e dos apps antigos em Flutter).
// Cores sólidas, cantos de 4 px, letra IBM Plex Sans, toques de no mínimo 48 dp.

export const cores = {
  marca: '#1F5A3D',
  marcaEscura: '#17472F',
  fundo: '#F3F4F3',
  superficie: '#FFFFFF',
  superficie2: '#F6F7F6',
  texto: '#1B2420',
  textoSuave: '#55605A',
  linha: '#D5D9D6',
  linhaForte: '#8E9792',
  sobreMarca: '#FFFFFF',
  sucesso: '#1E6B3A',
  atencao: '#8A5A00',
  erro: '#A12A1B',
  info: '#1F5A3D',
  neutro: '#55605A',
  /** Fundo claro da marca (item ativo do menu, avatar). */
  marcaClara: 'rgba(31, 90, 61, 0.12)',
} as const;

export const tamanhos = {
  textoPequeno: 14,
  textoCorpo: 16,
  textoDestaque: 17,
  textoTitulo: 20,
  textoTituloTela: 22,
  espaco1: 4,
  espaco2: 8,
  espaco3: 12,
  espaco4: 16,
  espaco5: 24,
  espaco6: 32,
  raioPequeno: 2,
  raio: 4,
  toqueMinimo: 48,
  toqueBotao: 52,
  toqueCampo: 52,
  cabecalhoAltura: 56,
  cabecalhoLogo: 32,
  gpsPrecisaoBaixaMetros: 20,
} as const;

/** Nomes das letras carregadas por cada app (ver `fontesDoApp`). */
export const fontes = {
  normal: 'IBMPlexSans',
  forte: 'IBMPlexSans-SemiBold',
} as const;

/** Arquivos das letras, para o `useFonts` de cada app. */
export const fontesDoApp = {
  [fontes.normal]: require('../assets/fonts/plex-400.ttf'),
  [fontes.forte]: require('../assets/fonts/plex-600.ttf'),
};

export const simboloMarca = require('../assets/simbolo.png');
/** Logo oficial completo (560 × 485), de apps/web/public/brand. Não recolorir nem distorcer. */
export const logoMarca = require('../assets/logo.png');
export const PROPORCAO_LOGO = 560 / 485;
