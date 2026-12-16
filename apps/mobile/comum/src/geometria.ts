// Geometria do contorno da propriedade, sem internet e sem biblioteca: área em hectares,
// linhas cruzadas, GeoJSON e o editor (adicionar, mover, desfazer, fechar).
//
// Pontos em [latitude, longitude] (como no mapa); GeoJSON em [longitude, latitude] (padrão).
import type { Ponto } from './mapa';

// ---------- área ----------
// A Terra é um elipsoide (WGS 84), não uma esfera. Para a área bater com o PostGIS e o QGIS,
// cada latitude é trocada pela "latitude autálica": nela, uma esfera de raio Rq tem exatamente
// a mesma área do elipsoide. Depois, a área do polígono nessa esfera vem do excesso esférico.

const A = 6378137; // semieixo maior (m)
const F = 1 / 298.257223563; // achatamento
const E2 = F * (2 - F); // excentricidade ao quadrado
const E = Math.sqrt(E2);
const rad = (g: number) => (g * Math.PI) / 180;

function q(phi: number): number {
  const s = Math.sin(phi);
  return (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
}
const QP = q(Math.PI / 2);
const RQ = A * Math.sqrt(QP / 2); // raio da esfera de mesma área (m)

/** Latitude autálica (radianos) a partir da latitude geodésica (graus). */
function autalica(latGraus: number): number {
  return Math.asin(Math.max(-1, Math.min(1, q(rad(latGraus)) / QP)));
}

/** Tira pontos repetidos em sequência (GPS parado, toque duplo) e o ponto final igual ao primeiro. */
export function limparPontos(pontos: Ponto[]): Ponto[] {
  const saida: Ponto[] = [];
  for (const p of pontos) {
    const ultimo = saida[saida.length - 1];
    if (!ultimo || ultimo[0] !== p[0] || ultimo[1] !== p[1]) saida.push(p);
  }
  if (saida.length > 1 && saida[0][0] === saida[saida.length - 1][0] && saida[0][1] === saida[saida.length - 1][1]) saida.pop();
  return saida;
}

/** Área do contorno em hectares (elipsoide WGS 84). Menos de 3 pontos: 0. */
export function areaHectares(pontos: Ponto[]): number {
  const p = limparPontos(pontos);
  if (p.length < 3) return 0;
  let excesso = 0;
  for (let i = 0; i < p.length; i++) {
    const [la1, lo1] = p[i];
    const [la2, lo2] = p[(i + 1) % p.length];
    const t1 = Math.tan(autalica(la1) / 2);
    const t2 = Math.tan(autalica(la2) / 2);
    const dLon = rad(lo2 - lo1);
    excesso += 2 * Math.atan2(Math.tan(dLon / 2) * (t1 + t2), 1 + t1 * t2);
  }
  return (Math.abs(excesso) * RQ * RQ) / 10000;
}

// ---------- linhas cruzadas ----------
// Num terreno (poucos km), tratar latitude/longitude como plano basta para saber se dois lados se cruzam.

function orientacao(a: Ponto, b: Ponto, c: Ponto): number {
  const v = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}
const entre = (a: Ponto, b: Ponto, c: Ponto) =>
  Math.min(a[0], b[0]) <= c[0] && c[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= c[1] && c[1] <= Math.max(a[1], b[1]);

function seCruzam(p1: Ponto, p2: Ponto, p3: Ponto, p4: Ponto): boolean {
  const o1 = orientacao(p1, p2, p3);
  const o2 = orientacao(p1, p2, p4);
  const o3 = orientacao(p3, p4, p1);
  const o4 = orientacao(p3, p4, p2);
  if (o1 !== o2 && o3 !== o4) return true;
  // Colineares e encostando: também é cruzamento (lados sobrepostos).
  return (o1 === 0 && entre(p1, p2, p3)) || (o2 === 0 && entre(p1, p2, p4)) || (o3 === 0 && entre(p3, p4, p1)) || (o4 === 0 && entre(p3, p4, p2));
}

/** Pares de lados (índice do lado i = do ponto i ao i+1) que se cruzam no contorno fechado. */
export function cruzamentos(pontos: Ponto[]): [number, number][] {
  const p = limparPontos(pontos);
  const n = p.length;
  const pares: [number, number][] = [];
  if (n < 4) return pares;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // vizinhos pelo fechamento
      if (seCruzam(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) pares.push([i, j]);
    }
  }
  return pares;
}

export type ProblemaContorno = 'poucos' | 'cruzado';

/** Por que o contorno ainda não pode ser fechado (null = pode). */
export function problemaParaFechar(pontos: Ponto[]): ProblemaContorno | null {
  if (limparPontos(pontos).length < 3) return 'poucos';
  if (cruzamentos(pontos).length) return 'cruzado';
  return null;
}

// ---------- GeoJSON ----------
export interface PoligonoGeoJson {
  type: 'Polygon';
  coordinates: [number, number][][];
}

/** Contorno → GeoJSON Polygon ([longitude, latitude], anel fechado). */
export function paraGeoJson(pontos: Ponto[]): PoligonoGeoJson {
  const anel = limparPontos(pontos).map(([la, lo]) => [lo, la] as [number, number]);
  if (anel.length) anel.push([...anel[0]] as [number, number]);
  return { type: 'Polygon', coordinates: [anel] };
}

/** GeoJSON (Polygon ou MultiPolygon do servidor) → pontos do contorno externo. */
export function deGeoJson(g: unknown): Ponto[] {
  const geo = g as { type?: string; coordinates?: unknown } | null;
  let anel: unknown;
  if (geo?.type === 'Polygon') anel = (geo.coordinates as unknown[][])?.[0];
  else if (geo?.type === 'MultiPolygon') anel = (geo.coordinates as unknown[][][])?.[0]?.[0];
  if (!Array.isArray(anel)) return [];
  return limparPontos(anel.filter((c) => Array.isArray(c) && c.length >= 2).map((c) => [Number(c[1]), Number(c[0])] as Ponto));
}

// ---------- editor ----------
export interface EstadoEditor {
  pontos: Ponto[];
  fechado: boolean;
  /** Estados anteriores, para desfazer (o mais recente no fim). */
  historico: { pontos: Ponto[]; fechado: boolean }[];
}

const LIMITE_HISTORICO = 200;
const guardar = (e: EstadoEditor): EstadoEditor['historico'] =>
  [...e.historico, { pontos: e.pontos, fechado: e.fechado }].slice(-LIMITE_HISTORICO);

/** Funções puras: cada ação devolve um estado novo (fácil de testar e de salvar como rascunho). */
export const editorContorno = {
  inicial(): EstadoEditor {
    return { pontos: [], fechado: false, historico: [] };
  },
  deContorno(pontos: Ponto[]): EstadoEditor {
    return { pontos: limparPontos(pontos), fechado: pontos.length >= 3, historico: [] };
  },
  adicionar(e: EstadoEditor, p: Ponto): EstadoEditor {
    if (e.fechado) return e;
    return { pontos: [...e.pontos, p], fechado: false, historico: guardar(e) };
  },
  mover(e: EstadoEditor, i: number, p: Ponto): EstadoEditor {
    if (i < 0 || i >= e.pontos.length) return e;
    return { ...e, pontos: e.pontos.map((x, k) => (k === i ? p : x)), historico: guardar(e) };
  },
  fechar(e: EstadoEditor): EstadoEditor {
    if (e.fechado || problemaParaFechar(e.pontos)) return e;
    return { pontos: limparPontos(e.pontos), fechado: true, historico: guardar(e) };
  },
  /** Volta a aceitar pontos novos (ex.: completar um contorno já salvo). */
  reabrir(e: EstadoEditor): EstadoEditor {
    if (!e.fechado) return e;
    return { ...e, fechado: false, historico: guardar(e) };
  },
  desfazer(e: EstadoEditor): EstadoEditor {
    const anterior = e.historico[e.historico.length - 1];
    if (!anterior) return e;
    return { ...anterior, historico: e.historico.slice(0, -1) };
  },
};
