// Assinatura do produtor: os traços do dedo viram uma imagem PNG preto e branco,
// no formato que a API aceita ("data:image/png;base64,..."). Tudo em JavaScript, sem biblioteca.
import { paraBase64 } from '@agrointegra/mobile-comum';

export type Traco = { x: number; y: number }[];

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(b: Uint8Array): number {
  let a = 1;
  let s = 0;
  for (let i = 0; i < b.length; i++) {
    a = (a + b[i]) % 65521;
    s = (s + a) % 65521;
  }
  return ((s << 16) | a) >>> 0;
}

/** zlib sem compressão (blocos "guardados"): válido para qualquer leitor de PNG. */
function zlibGuardado(dados: Uint8Array): Uint8Array {
  const blocos = Math.max(1, Math.ceil(dados.length / 65535));
  const out = new Uint8Array(2 + dados.length + blocos * 5 + 4);
  let o = 0;
  out[o++] = 0x78;
  out[o++] = 0x01;
  for (let i = 0; i < blocos; i++) {
    const ini = i * 65535;
    const tam = Math.min(65535, dados.length - ini);
    out[o++] = i === blocos - 1 ? 1 : 0;
    out[o++] = tam & 255;
    out[o++] = tam >>> 8;
    out[o++] = ~tam & 255;
    out[o++] = (~tam >>> 8) & 255;
    out.set(dados.subarray(ini, ini + tam), o);
    o += tam;
  }
  const ad = adler32(dados);
  out[o++] = ad >>> 24;
  out[o++] = (ad >>> 16) & 255;
  out[o++] = (ad >>> 8) & 255;
  out[o++] = ad & 255;
  return out;
}

function pedaco(tipo: string, dados: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + dados.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, dados.length);
  for (let i = 0; i < 4; i++) out[4 + i] = tipo.charCodeAt(i);
  out.set(dados, 8);
  dv.setUint32(8 + dados.length, crc32(out.subarray(4, 8 + dados.length)));
  return out;
}

/** PNG de 1 bit por ponto (preto = traço, branco = fundo). */
export function pngPretoEBranco(largura: number, altura: number, preto: (x: number, y: number) => boolean): Uint8Array {
  const porLinha = Math.ceil(largura / 8);
  const bruto = new Uint8Array(altura * (porLinha + 1));
  for (let y = 0; y < altura; y++) {
    const ini = y * (porLinha + 1);
    bruto[ini] = 0; // sem filtro
    for (let x = 0; x < largura; x++) {
      if (!preto(x, y)) bruto[ini + 1 + (x >> 3)] |= 0x80 >> (x & 7);
    }
    // Sobras do último byte ficam brancas.
    for (let x = largura; x < porLinha * 8; x++) bruto[ini + 1 + (x >> 3)] |= 0x80 >> (x & 7);
  }
  const cab = new Uint8Array(13);
  const dv = new DataView(cab.buffer);
  dv.setUint32(0, largura);
  dv.setUint32(4, altura);
  cab[8] = 1; // 1 bit
  cab[9] = 0; // tons de cinza
  const partes = [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pedaco('IHDR', cab),
    pedaco('IDAT', zlibGuardado(bruto)),
    pedaco('IEND', new Uint8Array(0)),
  ];
  const total = partes.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let o = 0;
  for (const p of partes) {
    png.set(p, o);
    o += p.length;
  }
  return png;
}

/** Desenha os traços (em pontos da tela) numa imagem do mesmo tamanho e devolve o PNG em data URL. */
export function assinaturaEmPng(tracos: Traco[], largura: number, altura: number, espessura = 3): string | null {
  const w = Math.max(1, Math.round(largura));
  const h = Math.max(1, Math.round(altura));
  if (!tracos.some((t) => t.length)) return null;
  const tinta = new Uint8Array(w * h);
  const r = espessura / 2;
  const carimbo = (cx: number, cy: number) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      if (y < 0 || y >= h) continue;
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (x < 0 || x >= w) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.25) tinta[y * w + x] = 1;
      }
    }
  };
  for (const t of tracos) {
    if (t.length === 1) carimbo(t[0].x, t[0].y);
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1];
      const b = t[i];
      const passos = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2));
      for (let k = 0; k <= passos; k++) carimbo(a.x + ((b.x - a.x) * k) / passos, a.y + ((b.y - a.y) * k) / passos);
    }
  }
  const png = pngPretoEBranco(w, h, (x, y) => tinta[y * w + x] === 1);
  return `data:image/png;base64,${paraBase64(png)}`;
}
