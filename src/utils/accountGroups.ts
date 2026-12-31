export interface AccountGroup {
  id: string;
  name: string;
}

export interface GroupableAccount {
  id: string;
  name: string;
  group_id?: string | null;
  is_default?: boolean | null;
  exclude_from_totals?: boolean | null;
}

export interface AccountEntry<T extends GroupableAccount> {
  id: string;
  name: string;
  /** null = conta solta (accounts tem só ela). */
  group: AccountGroup | null;
  accounts: T[];
}

/**
 * Junta as contas nos grupos. Conta sem grupo (ou com grupo desconhecido) vira
 * uma linha própria. Quem tem a conta padrão vem primeiro; o resto, por nome.
 */
export function buildAccountEntries<T extends GroupableAccount>(accounts: T[], groups: AccountGroup[]): AccountEntry<T>[] {
  const groupById = new Map(groups.map(g => [g.id, g]));
  const entries = new Map<string, AccountEntry<T>>();
  for (const account of accounts) {
    const group = (account.group_id && groupById.get(account.group_id)) || null;
    const { id, name } = group ?? account;
    const entry = entries.get(id);
    if (entry) entry.accounts.push(account);
    else entries.set(id, { id, name, group, accounts: [account] });
  }
  const hasDefault = (e: AccountEntry<T>) => Number(e.accounts.some(a => a.is_default));
  return [...entries.values()].sort((a, b) => hasDefault(b) - hasDefault(a) || a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Contas que somam no saldo do grupo: as "fora dos totais" ficam de fora, como
 * no saldo geral. Se todas estão fora, soma todas (senão o grupo mostraria zero).
 */
export function accountsInGroupTotal<T extends GroupableAccount>(accounts: T[]): T[] {
  const included = accounts.filter(a => !a.exclude_from_totals);
  return included.length ? included : accounts;
}

/** "3 contas", "1 de 3 contas" (busca/filtro), com "· 1 fora dos totais". */
export function groupSubtitle(visible: GroupableAccount[], size: number): string {
  const label = `${size} ${size === 1 ? 'conta' : 'contas'}`;
  const excluded = visible.filter(a => a.exclude_from_totals).length;
  const count = visible.length < size ? `${visible.length} de ${label}` : label;
  if (!excluded) return count;
  return excluded === visible.length ? `${count} · fora dos totais` : `${count} · ${excluded} fora dos totais`;
}
