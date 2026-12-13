// Ajudas de texto do técnico: CPF, datas no formato da API, busca sem acento.
export { semAcento as normalizarBusca } from '@agrointegra/mobile-comum';

/** Só os dígitos do CPF. */
export const digitosCpf = (texto: string): string => texto.replace(/\D/g, '');

/** CPF nunca completo na tela (mesmo formato da API): ***.456.789-** */
export function mascararCpf(digitos: string): string {
  if (digitos.length !== 11) return '***.***.***-**';
  return `***.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-**`;
}

/** Confere os dígitos verificadores do CPF. */
export function cpfValido(texto: string): boolean {
  const d = digitosCpf(texto);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const conta = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return conta(9) === Number(d[9]) && conta(10) === Number(d[10]);
}

/** Data para exibir: 20/11/2026 (de "AAAA-MM-DD..."). */
export function mostrarDia(iso?: string | null): string {
  if (!iso || iso.length < 10) return '';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

/** Dia do mês ("05" vira "5"). */
export function numeroDoDia(iso?: string | null): string {
  if (!iso || iso.length < 10) return '';
  const n = Number(iso.slice(8, 10));
  return Number.isFinite(n) ? String(n) : '';
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Mês abreviado: "nov". */
export function mesCurto(iso?: string | null): string {
  if (!iso || iso.length < 10) return '';
  const m = Number(iso.slice(5, 7));
  return m >= 1 && m <= 12 ? MESES[m - 1] : '';
}

/** Data e hora em ISO 8601 UTC (comparável como texto). */
export const isoUtc = (d: Date): string => d.toISOString();

/** Tira espaços; vazio vira null. */
export function limpar(v?: string | null): string | null {
  const t = v?.trim();
  return t ? t : null;
}
