// SHA-256, HMAC e PBKDF2 em JavaScript puro, para guardar o PIN só como "resumo"
// (nunca o PIN em si). Mesmo método do app antigo: PBKDF2-HMAC-SHA256, 20.000 voltas.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(dados: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const tamanhoBits = dados.length * 8;
  const total = Math.ceil((dados.length + 9) / 64) * 64;
  const m = new Uint8Array(total);
  m.set(dados);
  m[dados.length] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 8, Math.floor(tamanhoBits / 0x100000000));
  dv.setUint32(total - 4, tamanhoBits >>> 0);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]);
  return out;
}

function hmacPreparado(chave: Uint8Array): (msg: Uint8Array) => Uint8Array {
  let k = chave.length > 64 ? sha256(chave) : chave;
  const bloco = new Uint8Array(64);
  bloco.set(k);
  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    ipad[i] = bloco[i] ^ 0x36;
    opad[i] = bloco[i] ^ 0x5c;
  }
  return (msg) => {
    const dentro = new Uint8Array(64 + msg.length);
    dentro.set(ipad);
    dentro.set(msg, 64);
    const meio = sha256(dentro);
    const fora = new Uint8Array(96);
    fora.set(opad);
    fora.set(meio, 64);
    return sha256(fora);
  };
}

export function hmacSha256(chave: Uint8Array, msg: Uint8Array): Uint8Array {
  return hmacPreparado(chave)(msg);
}

/** PBKDF2-HMAC-SHA256 de um bloco (32 bytes). */
export function pbkdf2(senha: Uint8Array, sal: Uint8Array, voltas: number): Uint8Array {
  const hmac = hmacPreparado(senha);
  const primeiro = new Uint8Array(sal.length + 4);
  primeiro.set(sal);
  primeiro[sal.length + 3] = 1;
  let u = hmac(primeiro);
  const out = Uint8Array.from(u);
  for (let i = 1; i < voltas; i++) {
    u = hmac(u);
    for (let j = 0; j < 32; j++) out[j] ^= u[j];
  }
  return out;
}

// ---------- texto <-> bytes ----------

export function utf8(texto: string): Uint8Array {
  const out: number[] = [];
  for (const ch of texto) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

/** Bytes UTF-8 para texto. */
export function deUtf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let cp = c;
    if (c >= 0xf0) cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xe0) cp = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xc0) cp = ((c & 31) << 6) | (b[i++] & 63);
    s += String.fromCodePoint(cp);
  }
  return s;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function paraBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    s += i + 1 < b.length ? B64[(n >> 6) & 63] : '=';
    s += i + 2 < b.length ? B64[n & 63] : '=';
  }
  return s;
}

export function deBase64(s: string): Uint8Array {
  const limpo = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((limpo.length * 3) / 4));
  let j = 0;
  for (let i = 0; i < limpo.length; i += 4) {
    const n =
      (B64.indexOf(limpo[i]) << 18) |
      (B64.indexOf(limpo[i + 1]) << 12) |
      ((i + 2 < limpo.length ? B64.indexOf(limpo[i + 2]) : 0) << 6) |
      (i + 3 < limpo.length ? B64.indexOf(limpo[i + 3]) : 0);
    out[j++] = (n >> 16) & 255;
    if (i + 2 < limpo.length) out[j++] = (n >> 8) & 255;
    if (i + 3 < limpo.length) out[j++] = n & 255;
  }
  return out.slice(0, j);
}

export const paraHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

// ---------- PIN ----------

export const VOLTAS_PIN = 20000;

export function resumoPin(pin: string, salBase64: string, voltas = VOLTAS_PIN): string {
  return paraBase64(pbkdf2(utf8(pin), deBase64(salBase64), voltas));
}

/** Comparação em tempo constante. */
export function pinConfere(pin: string, salBase64: string, esperado: string, voltas = VOLTAS_PIN): boolean {
  const a = resumoPin(pin, salBase64, voltas);
  if (a.length !== esperado.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ esperado.charCodeAt(i);
  return dif === 0;
}

export const pinValido = (pin: string): boolean => /^\d{4,6}$/.test(pin);
