// Cor de fundo do "cartão" de conta/cartão nas telas de detalhes, pelo slug da
// instituição. Tons escuros da cor de cada banco: o texto em cima é branco.
const BANK_COLORS: Record<string, string> = {
  'banco-do-brasil': '#1e3a8a',
  bradesco: '#9f1239',
  btg: '#0f2f5f',
  c6: '#27272a',
  caixa: '#1e4e8c',
  inter: '#b3470b',
  itau: '#9a3412',
  'mercado-pago': '#075985',
  neon: '#0e6b7c',
  next: '#166534',
  nomad: '#713f12',
  nu: '#6b21a8',
  pagbank: '#166534',
  picpay: '#166534',
  safra: '#1e3a5f',
  santander: '#991b1b',
  sicoob: '#115e59',
  sicredi: '#166534',
  stone: '#166534',
  will: '#713f12',
  xp: '#27272a',
};

export const BENEFIT_CARD_COLOR = '#115e59';

export const bankColor = (slug: string | null | undefined): string => BANK_COLORS[slug ?? ''] ?? '#374151';
