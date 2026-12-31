// Paleta padrão do seletor de cor (ColorSwatchPicker) — mesmas cores usadas
// na criação rápida de tag/categoria.
export const PRESET_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6',
  '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#64748b',
];

export const randomPresetColor = (): string =>
  PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)];

/** Texto que lê melhor sobre uma cor escolhida pela pessoa (#rrggbb): escuro ou branco. */
export const textOn = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  // 0,18: ponto em que branco e preto têm o mesmo contraste com o fundo.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#09090b' : '#ffffff';
};
