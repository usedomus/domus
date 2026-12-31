// Pedaços de configuração dos gráficos de dívidas.
import { chartColors } from '@/utils/chartTheme';

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** 'YYYY-MM' → 'Set 26' (o ano evita confundir meses de anos diferentes). */
export const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;

/**
 * Linha de "hoje" no mês atual e faixa sombreada "previsão" do mês seguinte
 * até o fim do eixo. Rótulos em texto neutro (nunca na cor de série).
 */
export const forecastAnnotations = (labels: string[], todayIndex: number) => {
  if (todayIndex < 0) return {};
  const { grid, text } = chartColors();
  const xaxis: Record<string, unknown>[] = [{
    x: labels[todayIndex],
    borderColor: text,
    strokeDashArray: 4,
    label: { text: 'hoje', borderWidth: 0, orientation: 'horizontal', style: { background: 'transparent', color: text, fontSize: '11px' } },
  }];
  if (todayIndex < labels.length - 1) {
    xaxis.push({
      x: labels[todayIndex + 1],
      x2: labels[labels.length - 1],
      fillColor: grid,
      opacity: 0.5,
      borderColor: 'transparent',
      label: { text: 'previsão', borderWidth: 0, orientation: 'horizontal', position: 'top', textAnchor: 'end', style: { background: 'transparent', color: text, fontSize: '11px' } },
    });
  }
  return { xaxis };
};
