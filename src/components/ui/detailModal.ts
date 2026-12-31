import type { ActionIconName } from './actionIcons';

export interface DetailAction {
  key: string;
  label: string;
  /** Rótulo curto da barra do celular (padrão: label). */
  short?: string;
  icon: ActionIconName;
  tone?: 'primary' | 'danger';
  disabled?: boolean;
  run: () => void;
}

/** Barra do celular: até 4 ações cabem lado a lado; acima disso, 3 + "Mais". */
export const splitDockActions = (actions: DetailAction[]) =>
  actions.length <= 4 ? { dock: actions, more: [] } : { dock: actions.slice(0, 3), more: actions.slice(3) };
