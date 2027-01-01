<template>
  <div>
    <LoadingSpinner v-if="loading" size="md" />

    <div v-else-if="rows.length === 0" class="text-sm text-gray-500 dark:text-gray-400">
      Nenhum uso registrado ainda.
    </div>

    <div v-else class="space-y-5">
      <!-- Resumo por provedor (período selecionado) -->
      <div v-if="showRouter && providerSummary.router.calls > 0" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div class="rounded-xl bg-gray-50 p-3.5 dark:bg-gray-800/50">
          <p class="text-xs text-gray-500 dark:text-gray-400">OpenRouter</p>
          <p class="mt-1 text-xl font-bold text-gray-800 dark:text-white">{{ formatUSD(providerSummary.openrouter.cost) }}</p>
          <p class="text-xs text-gray-400">{{ providerSummary.openrouter.calls }} chamadas · {{ formatTokens(providerSummary.openrouter.tokens) }} tokens</p>
        </div>
        <div class="rounded-xl bg-gray-50 p-3.5 dark:bg-gray-800/50">
          <p class="text-xs text-gray-500 dark:text-gray-400">9Router</p>
          <p class="mt-1 text-xl font-bold text-gray-800 dark:text-white">{{ formatTokens(providerSummary.router.tokens) }} tokens</p>
          <p class="text-xs text-gray-400">{{ providerSummary.router.calls }} chamadas · custo no painel do 9Router</p>
        </div>
      </div>

      <!-- Total lifetime + seletor de período -->
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
            Total desde que a chave foi cadastrada
          </span>
          <p class="text-2xl font-bold text-gray-800 dark:text-white mt-1">{{ formatUSD(lifetimeTotalCost) }}</p>
        </div>
        <div class="flex items-center gap-1 p-1 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-white/[0.02]">
          <button
            v-for="opt in RANGE_OPTIONS"
            :key="opt.value"
            type="button"
            @click="range = opt.value"
            class="h-8 px-3 rounded-lg text-xs font-medium transition-colors"
            :class="range === opt.value
              ? 'bg-brand-500 text-gray-950'
              : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <!-- Tabs -->
      <div class="flex gap-5 border-b border-gray-200 dark:border-gray-800">
        <button
          v-for="tab in TABS"
          :key="tab.value"
          type="button"
          @click="activeTab = tab.value"
          class="pb-2.5 text-sm font-medium border-b-2 -mb-px transition-colors"
          :class="activeTab === tab.value
            ? 'border-brand-500 text-gray-800 dark:text-white'
            : 'border-transparent text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300'"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- Overview -->
      <template v-if="activeTab === 'overview'">
        <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div
            v-for="kpi in kpis"
            :key="kpi.label"
            class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/[0.02] p-4"
          >
            <p class="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{{ kpi.label }}</p>
            <p class="text-2xl font-bold mt-2" :class="kpi.color">{{ kpi.value }}</p>
          </div>
        </div>

        <div class="grid lg:grid-cols-[1fr_340px] gap-4">
          <!-- Grafo de nodes: gasto por modelo -->
          <div
            class="relative rounded-xl border border-gray-200 dark:border-gray-800 h-[380px] overflow-hidden bg-gray-50 dark:bg-gray-950/40 bg-[radial-gradient(circle,rgba(0,0,0,0.06)_1px,transparent_1px)] dark:bg-[radial-gradient(circle,rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:20px_20px]"
          >
            <svg v-if="graphNodes.length" viewBox="0 0 600 440" class="w-full h-full">
              <line
                v-for="node in graphNodes"
                :key="`line-${node.id}`"
                :x1="hub.x" :y1="hub.y" :x2="node.x" :y2="node.y"
                :stroke="node.color" :stroke-width="node.lineWidth" stroke-opacity="0.5"
              />
              <g v-for="node in graphNodes" :key="node.id">
                <circle :cx="node.x" :cy="node.y" :r="node.r + 8" :fill="node.color" fill-opacity="0.15" :stroke="node.color" stroke-width="2" />
                <circle :cx="node.x" :cy="node.y" :r="node.r" :fill="node.color" />
                <text :x="node.x" :y="node.y + node.r + 20" text-anchor="middle" class="fill-gray-700 dark:fill-gray-200" font-size="11" font-weight="600">{{ node.label }}</text>
                <text :x="node.x" :y="node.y + node.r + 34" text-anchor="middle" class="fill-gray-400 dark:fill-gray-500" font-size="10">{{ formatUSD(node.cost) }}</text>
              </g>
              <circle :cx="hub.x" :cy="hub.y" r="42" fill="#f59e0b" fill-opacity="0.15" stroke="#f59e0b" stroke-width="2" />
              <circle :cx="hub.x" :cy="hub.y" r="26" fill="#f59e0b" />
              <text :x="hub.x" :y="hub.y + 56" text-anchor="middle" class="fill-gray-700 dark:fill-gray-200" font-size="12" font-weight="700">IA</text>
            </svg>
            <div v-else class="absolute inset-0 flex flex-col items-center justify-center gap-2 text-gray-400 dark:text-gray-500 text-sm">
              <div class="w-14 h-14 rounded-full bg-brand-500/15 border-2 border-brand-500 flex items-center justify-center text-brand-500 font-bold">IA</div>
              Sem uso no período
            </div>
          </div>

          <!-- Recent Requests -->
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 h-[380px] flex flex-col p-3">
            <p class="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Recent Requests</p>
            <div class="grid grid-cols-[1fr_auto_auto] gap-x-2 text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide pb-2 border-b border-gray-200 dark:border-gray-800">
              <span>Model</span><span>In / Out</span><span class="text-right">When</span>
            </div>
            <div class="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800/60">
              <div v-for="(req, i) in recentRequests" :key="i" class="grid grid-cols-[1fr_auto_auto] gap-x-2 items-center py-2 text-xs">
                <span class="flex items-center gap-1.5 min-w-0 text-gray-700 dark:text-gray-200">
                  <span class="w-1.5 h-1.5 rounded-full shrink-0" :style="{ background: req.color }"></span>
                  <span class="truncate">{{ req.modelShort }}</span>
                </span>
                <span class="whitespace-nowrap text-gray-500 dark:text-gray-400">
                  <span class="text-brand-500">{{ req.inFmt }}&uarr;</span> <span class="text-blue-500">{{ req.outFmt }}&darr;</span>
                </span>
                <span class="text-right text-gray-400 dark:text-gray-500">{{ req.when }}</span>
              </div>
              <div v-if="recentRequests.length === 0" class="text-center text-xs text-gray-400 dark:text-gray-500 py-4">
                Sem requests ainda.
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- Details -->
      <template v-else>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div class="lg:col-span-2">
            <h4 class="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Custo por dia</h4>
            <apexchart type="bar" height="220" :options="dailyCostChartOptions" :series="dailyCostChartSeries" />
          </div>
          <div>
            <h4 class="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Custo por feature</h4>
            <apexchart type="donut" height="220" :options="sourceCostChartOptions" :series="sourceCostChartSeries" />
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { supabase } from '@/lib/supabase';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';

const props = defineProps<{ workspaceId: string | null | undefined; showRouter?: boolean }>();

interface UsageRow {
  source: string
  provider: string | null
  model: string | null
  cost_usd: number
  prompt_tokens: number | null
  completion_tokens: number | null
  cached_tokens: number | null
  created_at: string
}

type RangeValue = 'today' | '24h' | '7d' | '30d' | '60d';
type TabValue = 'overview' | 'details';

const RANGE_OPTIONS: { value: RangeValue; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '60d', label: '60D' },
];

const TABS: { value: TabValue; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'details', label: 'Details' },
];

const SOURCE_LABELS: Record<string, string> = {
  chat: 'Cato',
  'import-transactions': 'Importação',
  'dashboard-insights': 'Insights',
  'transaction-insight': 'Análise da transação',
  'embed-data': 'Busca por significado',
  'ai-settings-test': 'Teste de IA (configuração)',
  'learn-memory': 'Memória (Cato)',
  'categorize-pending-transactions': 'Categorizar pendentes',
  'suggest-tags-pending-transactions': 'Sugerir tags',
  'search-transactions-nl': 'Busca (Extrato)',
  'enrich-catalog-descriptions': 'Preencher descrições (cadastros)',
  'enrich-catalog-colors': 'Escolher cores (cadastros)',
  'enrich-catalog-describe': 'Gerar descrição (cadastros)',
  'categorization-rules-suggest': 'Sugerir regras',
  'categorization-rules-refine': 'Refinar regra',
  'categorization-rules-from-examples': 'Regra por exemplos',
  'categorization-rules-from-text': 'Regra por descrição',
  'cato-create-rule': 'Regra pelo Cato',
};

// Paleta pra nodes de modelo — hub fica com a cor brand (#f59e0b), então os
// modelos usam o restante da paleta, nunca essa cor (evita confundir com o hub).
const MODEL_COLORS = ['#3b82f6', '#10b981', '#8b5cf6', '#ec4899', '#06b6d4', '#f43f5e', '#84cc16'];
const OUTROS_COLOR = '#a1a1aa';
const MAX_GRAPH_NODES = 6;

const loading = ref(true);
const rows = ref<UsageRow[]>([]);
const range = ref<RangeValue>('30d');
const activeTab = ref<TabValue>('overview');

const hub = { x: 300, y: 200 };

const fetchUsage = async () => {
  if (!props.workspaceId) return;
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('ai_usage_log')
      .select('source, provider, model, cost_usd, prompt_tokens, completion_tokens, cached_tokens, created_at')
      .eq('workspace_id', props.workspaceId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    rows.value = data ?? [];
  } catch (err) {
    console.error('Erro ao carregar uso de IA:', err);
  } finally {
    loading.value = false;
  }
};

watch(() => props.workspaceId, fetchUsage, { immediate: true });

const rangeStart = computed(() => {
  const now = new Date();
  switch (range.value) {
    case 'today': {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      return d;
    }
    case '24h': return new Date(now.getTime() - 24 * 60 * 60 * 1000);
    case '7d': return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    case '30d': return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    case '60d': return new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
    default: return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
});

const filteredRows = computed(() => rows.value.filter((r) => new Date(r.created_at) >= rangeStart.value));

const lifetimeTotalCost = computed(() => rows.value.reduce((sum, r) => sum + Number(r.cost_usd), 0));

// Resumo por provedor no período: OpenRouter tem custo real; 9Router só tokens
// (o custo fica no painel do próprio 9Router).
const providerSummary = computed(() => {
  const summary = { openrouter: { calls: 0, cost: 0, tokens: 0 }, router: { calls: 0, tokens: 0 } };
  for (const r of filteredRows.value) {
    const tokens = (r.prompt_tokens ?? 0) + (r.completion_tokens ?? 0);
    if (r.provider === '9router') {
      summary.router.calls += 1;
      summary.router.tokens += tokens;
    } else {
      summary.openrouter.calls += 1;
      summary.openrouter.cost += Number(r.cost_usd) || 0;
      summary.openrouter.tokens += tokens;
    }
  }
  return summary;
});

const formatUSD = (value: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
const formatDate = (value: string) => new Date(value).toLocaleDateString('pt-BR');

const formatTokens = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
};

const shortModelName = (model: string | null) => {
  if (!model) return 'desconhecido';
  const afterSlash = model.includes('/') ? model.split('/').pop()! : model;
  return afterSlash.replace(/:free$/, '');
};

const relativeTime = (iso: string) => {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min}min atrás`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h atrás`;
  const days = Math.floor(hours / 24);
  return `${days}d atrás`;
};

// Cor por modelo estável (baseada no gasto lifetime, não no período
// selecionado) — assim a cor de um modelo não muda ao trocar de período
// entre o grafo e a tabela de Recent Requests.
const modelColorMap = computed(() => {
  const totals = new Map<string, number>();
  for (const r of rows.value) {
    const key = r.model || 'desconhecido';
    totals.set(key, (totals.get(key) ?? 0) + Number(r.cost_usd));
  }
  const sorted = Array.from(totals.keys()).sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0));
  const map = new Map<string, string>();
  sorted.forEach((model, i) => map.set(model, MODEL_COLORS[i % MODEL_COLORS.length]));
  return map;
});
const modelColorFor = (model: string | null) => modelColorMap.value.get(model || 'desconhecido') ?? OUTROS_COLOR;

const kpis = computed(() => {
  const fr = filteredRows.value;
  const sumField = (key: 'prompt_tokens' | 'completion_tokens' | 'cached_tokens') =>
    fr.reduce((sum, r) => sum + Number(r[key] ?? 0), 0);
  const cost = fr.reduce((sum, r) => sum + Number(r.cost_usd), 0);
  return [
    { label: 'Total Requests', value: fr.length.toLocaleString('pt-BR'), color: 'text-gray-800 dark:text-white' },
    { label: 'Input Tokens', value: formatTokens(sumField('prompt_tokens')), color: 'text-brand-500' },
    { label: 'Cached Tokens', value: formatTokens(sumField('cached_tokens')), color: 'text-blue-500' },
    { label: 'Output Tokens', value: formatTokens(sumField('completion_tokens')), color: 'text-emerald-500' },
    { label: 'Est. Cost', value: formatUSD(cost), color: 'text-gray-800 dark:text-white' },
  ];
});

const byModelInRange = computed(() => {
  const totals = new Map<string, number>();
  for (const r of filteredRows.value) {
    const key = r.model || 'desconhecido';
    totals.set(key, (totals.get(key) ?? 0) + Number(r.cost_usd));
  }
  const sorted = Array.from(totals.entries()).sort(([, a], [, b]) => b - a);
  if (sorted.length <= MAX_GRAPH_NODES) return sorted;
  const top = sorted.slice(0, MAX_GRAPH_NODES - 1);
  const restCost = sorted.slice(MAX_GRAPH_NODES - 1).reduce((sum, [, cost]) => sum + cost, 0);
  return [...top, ['Outros', restCost] as [string, number]];
});

const graphNodes = computed(() => {
  const entries = byModelInRange.value;
  if (entries.length === 0) return [];
  const maxCost = Math.max(...entries.map(([, cost]) => cost));
  const n = entries.length;
  const radius = 130;
  return entries.map(([model, cost], i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    const share = maxCost > 0 ? cost / maxCost : 0;
    return {
      id: model,
      label: model === 'Outros' ? 'Outros' : shortModelName(model),
      cost,
      x: hub.x + radius * Math.cos(angle),
      y: hub.y + radius * Math.sin(angle),
      r: Math.min(46, Math.max(16, 16 + 30 * share)),
      lineWidth: Math.min(4, Math.max(1, 1 + 3 * share)),
      color: model === 'Outros' ? OUTROS_COLOR : modelColorFor(model),
    };
  });
});

const recentRequests = computed(() =>
  [...rows.value]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 15)
    .map((r) => ({
      modelShort: shortModelName(r.model),
      inFmt: formatTokens(Number(r.prompt_tokens ?? 0)),
      outFmt: formatTokens(Number(r.completion_tokens ?? 0)),
      when: relativeTime(r.created_at),
      color: modelColorFor(r.model),
    })),
);

const dailyCosts = computed(() => {
  const byDay = new Map<string, number>();
  for (const row of filteredRows.value) {
    const day = row.created_at.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + Number(row.cost_usd));
  }
  return Array.from(byDay.entries()).sort(([a], [b]) => a.localeCompare(b));
});

const bySource = computed(() => {
  const totals = new Map<string, number>();
  for (const row of filteredRows.value) {
    totals.set(row.source, (totals.get(row.source) ?? 0) + Number(row.cost_usd));
  }
  return Array.from(totals.entries());
});

const dailyCostChartOptions = computed(() => ({
  chart: { toolbar: { show: false }, fontFamily: 'inherit' },
  plotOptions: { bar: { borderRadius: 4, columnWidth: '50%' } },
  colors: ['#f59e0b'],
  dataLabels: { enabled: false },
  xaxis: { categories: dailyCosts.value.map(([day]) => formatDate(day)) },
  yaxis: { labels: { formatter: (val: number) => formatUSD(val) } },
  tooltip: { y: { formatter: (val: number) => formatUSD(val) } },
}));

const dailyCostChartSeries = computed(() => [{ name: 'Custo', data: dailyCosts.value.map(([, cost]) => cost) }]);

const sourceCostChartOptions = computed(() => ({
  chart: { fontFamily: 'inherit', foreColor: '#9ca3af' },
  labels: bySource.value.map(([source]) => SOURCE_LABELS[source] ?? source),
  colors: ['#f59e0b', '#3b82f6', '#10b981', '#8b5cf6', '#ec4899', '#06b6d4', '#f43f5e'],
  legend: { position: 'bottom', labels: { colors: '#9ca3af' } },
  dataLabels: {
    formatter: (val: number) => `${Math.round(val)}%`,
    style: { colors: ['#ffffff'] },
  },
  plotOptions: {
    pie: {
      donut: {
        labels: {
          show: true,
          total: {
            show: true,
            label: 'Total',
            color: '#9ca3af',
            formatter: () => formatUSD(bySource.value.reduce((sum, [, cost]) => sum + cost, 0)),
          },
          value: { color: '#e5e7eb', formatter: (val: string) => formatUSD(Number(val)) },
        },
      },
    },
  },
  tooltip: { y: { formatter: (val: number) => formatUSD(val) } },
}));

const sourceCostChartSeries = computed(() => bySource.value.map(([, cost]) => cost));
</script>
