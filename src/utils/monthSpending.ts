// Gastos do mês por categoria (bloco e janela do Início).
export interface SpendingItem { key: string; day: string; name: string; source: string; value: number }
export interface SpendingCategory { id: string; name: string; color: string; value: number; items: SpendingItem[] }
export interface SpendingRow extends SpendingCategory { shareLabel: string; barPct: number; overBudgetPct: number }

/** Quantas categorias o Início mostra antes de juntar o resto em "Demais (N)". */
export const TOP_CATEGORIES = 5;

export const overBudgetPct = (value: number, limit: number | undefined) =>
  limit && value > limit ? Math.round(((value - limit) / limit) * 100) : 0;

const shareLabel = (value: number, total: number) => {
  const share = (value / total) * 100;
  return share < 1 ? 'menos de 1%' : `${Math.round(share)}%`;
};

/** Da maior para a menor; a barra é relativa à maior categoria. */
export const spendingRows = (categories: SpendingCategory[], budgets: Record<string, number>): SpendingRow[] => {
  const sorted = [...categories].sort((a, b) => b.value - a.value);
  const total = sorted.reduce((sum, c) => sum + c.value, 0);
  return sorted.map((c) => ({
    ...c,
    items: [...c.items].sort((a, b) => b.day.localeCompare(a.day) || b.value - a.value),
    shareLabel: shareLabel(c.value, total),
    barPct: Math.max(1, (c.value / sorted[0].value) * 100),
    overBudgetPct: overBudgetPct(c.value, budgets[c.id]),
  }));
};

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Busca por nome da categoria, sem diferenciar acento nem maiúscula. */
export const searchSpending = (rows: SpendingRow[], query: string) => rows.filter((r) => plain(r.name).includes(plain(query)));
