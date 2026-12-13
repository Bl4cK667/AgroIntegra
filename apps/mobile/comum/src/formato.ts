// Datas, dinheiro e números em português, sem depender do idioma do aparelho.

export const meses = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
export const mesesCurtos = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Começa no domingo (igual ao `getDay()`). */
export const diasDaSemana = [
  'domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado',
];
/** Cabeçalho do calendário, começando no domingo. */
export const iniciaisDaSemana = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

const dois = (n: number): string => String(n).padStart(2, '0');

/** Lê "AAAA-MM-DD" (dia, ao meio-dia local) ou data e hora ISO (no horário local). */
export function lerData(v: string | Date): Date {
  if (v instanceof Date) return v;
  if (v.length === 10) {
    const [a, m, d] = v.split('-').map(Number);
    return new Date(a, m - 1, d, 12);
  }
  return new Date(v);
}

/** "AAAA-MM-DD" no horário do aparelho. */
export function diaIso(d: Date = new Date()): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export function somarDias(dias: number, base: Date = new Date()): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + dias, base.getHours(), base.getMinutes());
}

/** Agora, em UTC (formato da API). */
export const agoraIso = (): string => new Date().toISOString();

/** 12/12/2026 */
export function fData(v: string | Date): string {
  const d = lerData(v);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** 12/12 */
export function fDiaMes(v: string | Date): string {
  const d = lerData(v);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
}

/** 08:30 */
export function fHora(v: string | Date): string {
  const d = lerData(v);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** "12 dez" */
export function fCurta(v: string | Date): string {
  const d = lerData(v);
  return `${d.getDate()} ${mesesCurtos[d.getMonth()]}`;
}

/** "Sábado, 12 de dezembro" */
export function fLonga(v: string | Date): string {
  const d = lerData(v);
  const s = `${diasDaSemana[d.getDay()]}, ${d.getDate()} de ${meses[d.getMonth()]}`;
  return s[0].toUpperCase() + s.slice(1);
}

export const maiuscula = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function saudacao(em: Date = new Date()): string {
  const h = em.getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** "hoje", "amanhã", "ontem", "em 3 dias", "há 2 dias" */
export function relativo(v: string | Date, hoje: Date = new Date()): string {
  const t = lerData(v);
  const n = Math.round(
    (Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) /
      86400000,
  );
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}

function grupos(n: number): string {
  const s = String(Math.abs(n));
  let r = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) r += '.';
    r += s[i];
  }
  return r;
}

/** R$ 1.234,56 */
export function dinheiro(v: number): string {
  const centavos = Math.round(v * 100);
  const abs = Math.abs(centavos);
  return `${centavos < 0 ? '-' : ''}R$ ${grupos(Math.floor(abs / 100))},${dois(abs % 100)}`;
}

/** 12,34 (duas casas, vírgula) */
export function decimal2(v: number): string {
  const centavos = Math.round(v * 100);
  const abs = Math.abs(centavos);
  return `${centavos < 0 ? '-' : ''}${grupos(Math.floor(abs / 100))},${dois(abs % 100)}`;
}

/** Número digitado: aceita "1.234,50", "12,5" ou "12.5". */
export function lerNumero(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** (66) 99876-5432 */
export function mascaraTelefone(v: string): string {
  const x = v.replace(/\D/g, '').slice(0, 11);
  if (!x) return '';
  if (x.length <= 2) return `(${x}`;
  if (x.length <= 7) return `(${x.slice(0, 2)}) ${x.slice(2)}`;
  return `(${x.slice(0, 2)}) ${x.slice(2, 7)}-${x.slice(7)}`;
}

/** Busca sem acento e sem maiúsculas. */
export function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Iniciais do nome ("José da Silva" -> "JS"), ignorando "da", "de", "e". */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter((p) => p.length > 2);
  if (!partes.length) {
    const n = nome.trim();
    return n ? n[0].toUpperCase() : '?';
  }
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (primeira + ultima).toUpperCase();
}
