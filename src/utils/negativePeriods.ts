// Trechos em que o saldo previsto fica abaixo de zero (alerta do Início). Pode
// haver mais de um na mesma previsão: cada um tem as suas datas e o seu pior dia.
import { formatBRL } from './currency.ts';

export interface BalanceDay { date: string; balance: number }
export interface NegativePeriod {
  from: string;
  to: string;
  /** Dia em que volta a zero ou mais, com o saldo dele; null se a previsão acaba no negativo. */
  back: BalanceDay | null;
  min: BalanceDay;
}

// Mesma folga de _cashflow_projection no banco: resto de centavo não conta.
const EPS = 0.005;

export const dayMonth = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

export const negativePeriods = (days: BalanceDay[]): NegativePeriod[] => {
  const periods: NegativePeriod[] = [];
  let current: NegativePeriod | null = null;
  for (const { date, balance } of days) {
    if (balance >= -EPS) {
      if (current) current.back = { date, balance };
      current = null;
    } else if (!current) {
      current = { from: date, to: date, back: null, min: { date, balance } };
      periods.push(current);
    } else {
      current.to = date;
      if (balance < current.min.balance) current.min = { date, balance };
    }
  }
  return periods;
};

export const negativeSummary = (days: BalanceDay[]): { headline: string; detail: string } | null => {
  const [first, ...later] = negativePeriods(days);
  if (!first) return null;

  let when = `a partir de ${dayMonth(first.from)}`;
  if (first.back) when = first.to === first.from ? `em ${dayMonth(first.from)}` : `de ${dayMonth(first.from)} a ${dayMonth(first.to)}`;

  const lowest = `Somando todas as contas, chega a ${formatBRL(first.min.balance)} em ${dayMonth(first.min.date)}`;
  let detail = `${lowest} e segue negativo até ${dayMonth(first.to)}, último dia da previsão.`;
  const recovery = first.back && `${lowest}. Volta ao positivo em ${dayMonth(first.back.date)}, com ${formatBRL(first.back.balance)}`;
  if (recovery) detail = `${recovery}.`;
  if (recovery && later.length) {
    const worst = later.reduce((a, b) => (b.min.balance < a.min.balance ? b : a), later[0]).min;
    detail = `${recovery}, mas fica negativo de novo em ${dayMonth(later[0].from)} e chega a ${formatBRL(worst.balance)} em ${dayMonth(worst.date)}.`;
  }
  return { headline: `O saldo das suas contas fica negativo ${when}`, detail };
};
