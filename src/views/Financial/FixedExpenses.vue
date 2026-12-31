<template>
  <AdminLayout>
    <div class="flex flex-col gap-5 font-sans text-gray-900 dark:text-gray-50">
      <!-- Cabeçalho -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="font-outfit text-2xl font-semibold sm:text-[26px]">Gastos fixos</h1>
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="flex h-11 items-center rounded-full border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            <button type="button" aria-label="Mês anterior" class="h-11 w-11 text-lg text-gray-600 disabled:text-gray-300 dark:text-gray-300 dark:disabled:text-gray-600" :disabled="!canGoPrev" @click="shiftSelected(-1)">‹</button>
            <span class="min-w-[8.5rem] text-center text-sm font-semibold">{{ monthTitle }}</span>
            <button type="button" aria-label="Próximo mês" class="h-11 w-11 text-lg text-gray-600 disabled:text-gray-300 dark:text-gray-300 dark:disabled:text-gray-600" :disabled="!canGoNext" @click="shiftSelected(1)">›</button>
          </div>
          <span v-if="isPreviewMonth" class="rounded-full bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">Prévia</span>
          <button
            v-if="canWrite"
            type="button"
            class="h-11 rounded-full border border-gray-300 bg-white px-[18px] text-sm font-semibold hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:bg-transparent dark:hover:bg-gray-800"
            :disabled="generating"
            @click="generate(false)"
          >
            {{ generating ? 'Gerando…' : generateLabel }}
          </button>
          <ThemeToggle />
          <BalanceVisibilityToggle />
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <template v-else>
        <!-- Sem relatório -->
        <section v-if="!report" class="flex flex-col items-start gap-3 rounded-[20px] border border-gray-200 bg-white p-7 dark:border-gray-800 dark:bg-white/[0.03]">
          <h2 class="text-lg font-semibold">{{ isPreviewMonth ? `Sem prévia de ${monthTitle}` : `Sem relatório de ${monthTitle}` }}</h2>
          <p class="max-w-xl text-sm text-gray-500 dark:text-gray-400">
            <template v-if="isPreviewMonth">A prévia usa os gastos fixos de hoje para mostrar como fica o mês que vem. Ela é substituída pelo relatório de verdade no dia 15.</template>
            <template v-else-if="selectedMonth === currentMonth">O relatório sai sozinho todo dia 15. Confirme os itens abaixo e gere agora para ver o deste mês.</template>
            <template v-else>Gere o relatório deste mês para analisar. Ele usa os lançamentos daquele mês e a classificação de gastos fixos de hoje.</template>
          </p>
        </section>

        <!-- Destaque -->
        <section v-else aria-label="Total comprometido" class="flex flex-col gap-6 rounded-[20px] border border-gray-200 bg-white p-5 sm:p-7 dark:border-gray-800 dark:bg-white/[0.03]">
          <div class="flex flex-wrap items-end justify-between gap-5">
            <div class="flex flex-col gap-1.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Comprometido por mês</span>
              <span class="font-outfit text-[42px] font-semibold leading-none tracking-tight tabular-nums sm:text-[56px]">{{ brl0(totals.committed) }}</span>
              <span v-if="totals.variable" class="text-sm text-gray-500 dark:text-gray-400">
                + <strong class="font-semibold text-gray-700 dark:text-gray-200">{{ brl0(totals.variable) }}</strong> que variam todo mês ≈
                <strong class="font-semibold text-gray-700 dark:text-gray-200">{{ brl0(totals.committed + totals.variable) }}</strong>
              </span>
            </div>
            <div v-if="nextDrop" class="flex max-w-[380px] items-start gap-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 dark:border-emerald-900 dark:bg-emerald-950/60">
              <svg class="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7l6 6 4-4 8 8" /><path d="M21 11v6h-6" /></svg>
              <span class="min-w-0 text-sm leading-snug text-emerald-900 [overflow-wrap:anywhere] dark:text-emerald-100">
                Em <strong>{{ monthShort(nextDrop.month) }}</strong> cai para <strong>{{ brl0(nextDrop.committed) }}</strong>: sai {{ nextDrop.ending.join(', ') }}.
              </span>
            </div>
          </div>
          <div class="flex flex-col gap-2.5">
            <div class="flex h-3 overflow-hidden rounded-full bg-gray-100 sm:h-3.5 dark:bg-gray-800">
              <div class="bg-brand-500" :style="{ width: `${share.fixed}%` }"></div>
              <div class="bg-sky-400" :style="{ width: `${share.term}%` }"></div>
              <div class="bg-gray-400 dark:bg-gray-600" :style="{ width: `${share.variable}%` }"></div>
            </div>
            <div class="grid grid-cols-3 gap-2 text-xs text-gray-500 sm:flex sm:flex-wrap sm:gap-5 sm:text-[13px] dark:text-gray-400">
              <span class="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2"><span class="hidden h-2.5 w-2.5 rounded-sm bg-brand-500 sm:inline-block"></span>Fixos <strong class="text-sm tabular-nums text-gray-900 sm:text-[13px] dark:text-gray-100">{{ brl0(totals.fixed) }}</strong></span>
              <span class="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2"><span class="hidden h-2.5 w-2.5 rounded-sm bg-sky-400 sm:inline-block"></span>Com prazo <strong class="text-sm tabular-nums text-gray-900 sm:text-[13px] dark:text-gray-100">{{ brl0(totals.term) }}</strong></span>
              <span class="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2"><span class="hidden h-2.5 w-2.5 rounded-sm bg-gray-400 sm:inline-block dark:bg-gray-600"></span>Varia todo mês <strong class="text-sm tabular-nums text-gray-900 sm:text-[13px] dark:text-gray-100">{{ brl0(totals.variable) }}</strong></span>
            </div>
          </div>
          <p v-if="report.is_preview" class="-mt-2 text-xs text-sky-700 dark:text-sky-300">
            Prévia feita com os dados de {{ monthLong(currentMonth) }}. Ela é substituída pelo relatório de verdade no dia 15 de {{ monthLong(selectedMonth) }}.
          </p>
        </section>

        <!-- A confirmar -->
        <section
          v-if="showClassification && (pending.length || changedSinceReport)"
          aria-label="A confirmar"
          class="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3.5 dark:border-brand-500/25 dark:bg-brand-500/10"
        >
          <span class="text-sm font-semibold text-brand-700 dark:text-brand-300">
            {{ pending.length ? `${pending.length} para confirmar` : 'Nada para confirmar' }}
          </span>
          <span
            v-for="c in pending"
            :key="keyOf(c)"
            class="inline-flex max-w-full items-center gap-2.5 rounded-full border border-gray-300 bg-white py-1.5 pl-3.5 pr-1.5 text-[13px] dark:border-gray-700 dark:bg-gray-900"
          >
            <span class="truncate">{{ c.label }}</span>
            <span class="shrink-0 tabular-nums text-gray-500 dark:text-gray-400">{{ brl0(Number(c.current_amount ?? 0)) }}</span>
            <template v-if="canWrite">
              <button type="button" :disabled="saving" class="h-8 shrink-0 rounded-full bg-emerald-100 px-3 text-xs font-semibold text-emerald-800 disabled:opacity-50 dark:bg-emerald-950 dark:text-emerald-300" @click="decide(c, 'confirmed')">É fixo</button>
              <button type="button" :disabled="saving" class="h-8 shrink-0 rounded-full bg-gray-100 px-3 text-xs text-gray-700 disabled:opacity-50 dark:bg-gray-800 dark:text-gray-300" @click="decide(c, 'dismissed')">Não é</button>
            </template>
          </span>
          <span v-if="changedSinceReport" class="basis-full text-xs text-brand-700 dark:text-brand-300">Você mudou a classificação. Gere de novo para atualizar os números.</span>
        </section>

        <!-- Classificados -->
        <section v-if="showClassification && showDecided" aria-label="Já classificados" class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
          <h2 class="mb-2 text-sm font-semibold">Já classificados ({{ decided.length }})</h2>
          <ul class="divide-y divide-gray-100 dark:divide-gray-800">
            <li v-for="c in decided" :key="keyOf(c)" class="flex items-center justify-between gap-2 py-2 text-sm">
              <span class="min-w-0 truncate" :class="c.status === 'dismissed' ? 'text-gray-400 line-through dark:text-gray-500' : ''">
                {{ c.item_label || c.label }} · {{ brl0(Number(c.expected_amount ?? c.current_amount ?? 0)) }}
              </span>
              <button v-if="canWrite" type="button" :disabled="saving" class="h-9 shrink-0 px-2 text-xs font-semibold text-brand-600 disabled:opacity-50 dark:text-brand-400" @click="reset(c)">Desfazer</button>
            </li>
          </ul>
        </section>

        <template v-if="report">
          <!-- Escada -->
          <section v-if="steps.length" aria-label="Quando o valor cai" class="flex flex-col gap-3">
            <h2 class="text-[15px] font-semibold text-gray-800 dark:text-gray-200">Quando o valor cai</h2>
            <div class="flex gap-2.5 overflow-x-auto pb-1">
              <div v-for="s in steps" :key="s.month" class="flex min-w-[140px] max-w-[240px] shrink-0 flex-col gap-1.5 rounded-2xl border border-gray-200 bg-white p-3 sm:min-w-[168px] sm:px-4 sm:py-3.5 dark:border-gray-800 dark:bg-white/[0.03]">
                <span class="text-xs text-gray-500 dark:text-gray-400">{{ monthShort(s.month) }}</span>
                <span class="font-outfit text-lg font-semibold tabular-nums sm:text-xl">{{ brl0(s.committed) }}</span>
                <span class="text-xs tabular-nums text-emerald-600 dark:text-emerald-400">−{{ brl0(s.delta) }}</span>
                <span class="hidden text-xs leading-snug text-gray-500 [overflow-wrap:anywhere] line-clamp-3 sm:block dark:text-gray-400" :title="s.ending.join(', ')">{{ s.ending.join(', ') }}</span>
              </div>
            </div>
          </section>

          <!-- Lista com abas -->
          <section aria-label="Gastos do mês" class="overflow-hidden rounded-[20px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-1.5 py-1.5 sm:px-5 sm:py-4 dark:border-gray-800">
              <div role="tablist" aria-label="Filtrar" class="flex gap-1.5 overflow-x-auto rounded-xl p-1 sm:bg-gray-50 dark:sm:bg-gray-950">
                <button
                  v-for="t in tabs"
                  :key="t.id"
                  type="button"
                  role="tab"
                  :aria-selected="tab === t.id"
                  class="h-10 shrink-0 rounded-[9px] px-3.5 text-[13px] font-semibold sm:h-9"
                  :class="tab === t.id ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-50' : 'text-gray-500 dark:text-gray-400'"
                  @click="tab = t.id"
                >
                  {{ t.label }} <span class="hidden opacity-70 tabular-nums sm:inline">{{ t.count }}</span>
                </button>
              </div>
              <div v-if="showClassification && canWrite" class="flex items-center gap-1 px-2 sm:px-0">
                <button type="button" class="h-10 px-2 text-[13px] font-semibold text-gray-500 dark:text-gray-400" @click="showDecided = !showDecided">Classificados ({{ decided.length }})</button>
                <button type="button" class="h-10 px-2 text-[13px] font-semibold text-brand-600 dark:text-brand-400" @click="showManual = !showManual">{{ showManual ? 'Cancelar' : '+ Adicionar item' }}</button>
              </div>
            </div>

            <form v-if="showManual && canWrite" class="grid grid-cols-1 gap-2 border-b border-gray-200 bg-gray-50 p-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] dark:border-gray-800 dark:bg-gray-950" @submit.prevent="addManual">
              <label class="sr-only" for="fx-label">Nome</label>
              <input id="fx-label" v-model="manual.label" required placeholder="Nome (ex.: Energia)" class="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900" />
              <label class="sr-only" for="fx-amount">Valor por mês</label>
              <input id="fx-amount" v-model.number="manual.amount" required type="number" min="0" step="0.01" placeholder="Valor/mês" class="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900" />
              <label class="sr-only" for="fx-kind">Tipo</label>
              <select id="fx-kind" v-model="manual.kind" class="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900">
                <option value="fixed">Fixo</option>
                <option value="term">Com prazo</option>
              </select>
              <label class="sr-only" for="fx-end">Último pagamento</label>
              <input id="fx-end" v-model="manual.endsOn" :required="manual.kind === 'term'" :disabled="manual.kind !== 'term'" type="month" class="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900" />
              <button type="submit" :disabled="saving" class="h-11 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-gray-900 disabled:opacity-60">Salvar</button>
            </form>

            <!-- Computador: grade -->
            <div class="hidden overflow-x-auto sm:block">
              <div class="min-w-[760px]">
                <div class="grid grid-cols-[minmax(0,2.4fr)_120px_minmax(0,1.3fr)_110px_110px_minmax(0,1.5fr)] gap-x-4 px-5 py-2.5 text-xs text-gray-500 dark:text-gray-400">
                  <span>Item</span><span>Tipo</span><span>Onde paga</span><span class="text-right">Média 6m</span><span class="text-right">Atual</span><span>Até</span>
                </div>
                <div
                  v-for="r in visibleRows"
                  :key="r.key"
                  class="grid grid-cols-[minmax(0,2.4fr)_120px_minmax(0,1.3fr)_110px_110px_minmax(0,1.5fr)] items-center gap-x-4 border-t border-gray-100 px-5 py-3 text-sm dark:border-gray-800/70"
                >
                  <span class="flex min-w-0 flex-col">
                    <span class="truncate font-medium">{{ r.label }}</span>
                    <span class="truncate text-xs text-gray-500 dark:text-gray-400">{{ r.category || '—' }}</span>
                  </span>
                  <span><span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="PILL[r.type].css">{{ PILL[r.type].label }}</span></span>
                  <span class="truncate text-gray-600 dark:text-gray-300">{{ r.payment || '—' }}</span>
                  <span class="text-right tabular-nums text-gray-500 dark:text-gray-400">{{ r.avg === null ? '—' : num0(r.avg) }}</span>
                  <span class="text-right font-semibold tabular-nums">{{ num0(r.amount) }}</span>
                  <span class="flex flex-col gap-1.5">
                    <span class="text-[13px] text-gray-600 dark:text-gray-300">{{ r.until || '—' }}</span>
                    <span v-if="r.done !== null" class="block h-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                      <span class="block h-full bg-sky-400" :style="{ width: `${r.done}%` }"></span>
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <!-- Celular: lista -->
            <div class="sm:hidden">
              <div v-for="r in visibleRows" :key="r.key" class="flex justify-between gap-3 border-t border-gray-100 px-4 py-3 dark:border-gray-800/70">
                <div class="flex min-w-0 flex-col gap-1">
                  <span class="truncate text-sm font-medium">{{ r.label }}</span>
                  <span class="flex min-w-0 items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                    <span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="PILL[r.type].css">{{ PILL[r.type].label }}</span>
                    <span class="truncate">{{ r.type === 'variable' ? r.category : r.payment || r.category }}</span>
                  </span>
                </div>
                <div class="flex shrink-0 flex-col items-end gap-1">
                  <span class="text-[15px] font-semibold tabular-nums">{{ brl0(r.amount) }}</span>
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ r.mobileSide }}</span>
                </div>
              </div>
            </div>

            <p v-if="!visibleRows.length" class="border-t border-gray-100 px-5 py-6 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">Nada nesta lista.</p>

            <div class="flex justify-between gap-7 border-t border-gray-200 px-4 py-3.5 text-sm sm:justify-end sm:px-5 sm:py-4 dark:border-gray-800">
              <span class="text-gray-500 dark:text-gray-400">Nesta lista <strong class="ml-1 tabular-nums text-gray-900 dark:text-gray-50">{{ brl0(listTotal) }}</strong></span>
            </div>
          </section>

          <!-- Resumo da IA -->
          <details v-if="report.summary_md" class="rounded-2xl border border-gray-200 bg-white px-[18px] py-3.5 dark:border-gray-800 dark:bg-white/[0.03]">
            <summary class="cursor-pointer text-sm font-semibold text-gray-800 dark:text-gray-200">
              {{ report.model ? 'Resumo escrito pela IA' : 'Resumo' }}
              <span class="font-normal text-gray-500 dark:text-gray-400">· {{ originLabel }}</span>
            </summary>
            <div class="summary-md mt-3 text-sm leading-relaxed text-gray-700 dark:text-gray-300" v-html="summaryHtml"></div>
          </details>
        </template>
      </template>
    </div>

    <ConfirmModal
      :show="confirmReplace"
      title="Substituir relatório"
      message="Este mês tem um relatório feito por uma IA externa (MCP). Substituir pelo relatório gerado pelo Domus?"
      confirm-label="Substituir"
      confirming-label="Gerando..."
      :loading="generating"
      @cancel="confirmReplace = false"
      @confirm="generate(true)"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Gastos fixos (Planejar), layout "Resumo em destaque": o comprometido em
// grande, a próxima queda, a escada de quando o valor cai e uma lista única com
// abas (fixos, com prazo, a confirmar e o que varia todo mês).
//
// - O relatório de cada mês vem de fixed_expense_reports: cron do dia 15,
//   "Gerar" (também meses passados) ou IA externa via MCP. O mês seguinte tem
//   uma prévia (is_preview), substituída pelo relatório de verdade no dia 15.
// - A classificação (A confirmar / Classificados) é sempre o estado atual
//   (get_fixed_expense_candidates → fixed_expense_items).
import { computed, reactive, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ThemeToggle from '@/components/layout/header/ThemeToggle.vue';
import BalanceVisibilityToggle from '@/components/layout/header/BalanceVisibilityToggle.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import { supabase } from '@/lib/supabase';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';

type Kind = 'fixed' | 'term';
type Source = 'subscription' | 'recurrence' | 'installment' | 'payable' | 'merchant' | 'manual';
type RowType = 'fixed' | 'term' | 'pending' | 'variable';
type Tab = 'all' | 'fixed' | 'term' | 'variable';

interface ReportItem { source: Source; source_ref: string; label: string; kind: Kind; category: string | null; amount: number; avg_amount: number | null; ends_on: string | null; payment?: string | null }
interface VariableItem { category_id: string; label: string; parent: string | null; avg_amount: number; amount: number; months_seen: number }
interface TimelinePoint { month: string; committed: number; ending: string[] }
interface Report {
  id: string;
  month: string;
  generated_by: 'cron' | 'user' | 'mcp';
  model: string | null;
  is_preview: boolean;
  items: ReportItem[];
  to_confirm?: ReportItem[];
  variable?: VariableItem[];
  totals: { fixed: number; term: number; committed: number; to_confirm: number; to_confirm_count: number; items_count: number; variable?: number };
  timeline: TimelinePoint[];
  summary_md: string | null;
  updated_at: string;
}
interface Candidate {
  source: Source; source_ref: string; label: string; kind: Kind; category_id: string | null; category_name: string | null;
  current_amount: number | null; avg_amount: number | null; ends_on: string | null;
  status: 'confirmed' | 'dismissed' | null; expected_amount: number | null; item_label: string | null;
}
interface Row { key: string; type: RowType; label: string; category: string | null; payment: string | null; avg: number | null; amount: number; until: string | null; done: number | null; mobileSide: string }

const PILL: Record<RowType, { label: string; css: string }> = {
  fixed: { label: 'Fixo', css: 'bg-brand-500/15 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300' },
  term: { label: 'Com prazo', css: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  pending: { label: 'A confirmar', css: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
  variable: { label: 'Varia', css: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300' },
};
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const todayBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const shiftMonth = (month: string, delta: number) => {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}-01`;
};
const currentMonth = `${todayBR().slice(0, 7)}-01`;
const minMonth = shiftMonth(currentMonth, -24);
const maxMonth = shiftMonth(currentMonth, 1);
const monthShort = (date: string) => { const [y, m] = date.split('-').map(Number); return `${MONTHS_SHORT[m - 1]}/${y}`; };
const monthLong = (date: string) => { const [y, m] = date.split('-').map(Number); return `${MONTHS_LONG[m - 1]} de ${y}`; };
const num0 = (v: number) => Math.round(v).toLocaleString('pt-BR');
const brl0 = (v: number) => `R$ ${num0(v)}`;
const keyOf = (c: { source: string; source_ref: string }) => `${c.source}|${c.source_ref}`;
// Parcelas que faltam, do mês do relatório até o último pagamento (inclusive).
const remaining = (month: string, endsOn: string) => {
  const [y1, m1] = month.split('-').map(Number);
  const [y2, m2] = endsOn.split('-').map(Number);
  return (y2 * 12 + m2) - (y1 * 12 + m1) + 1;
};

const workspaceStore = useWorkspaceStore();
const { currentWorkspace, currentRole } = storeToRefs(workspaceStore);
const { success, error: showError } = useToast();

const loading = ref(true);
const generating = ref(false);
const saving = ref(false);
const reports = ref<Report[]>([]);
const candidates = ref<Candidate[]>([]);
const selectedMonth = ref(currentMonth);
const tab = ref<Tab>('all');
const changedSinceReport = ref(false);
const showManual = ref(false);
const showDecided = ref(false);
const confirmReplace = ref(false);
const manual = reactive({ label: '', amount: null as number | null, kind: 'fixed' as Kind, endsOn: '' });

const canWrite = computed(() => !!currentRole.value && currentRole.value !== 'viewer');
const report = computed(() => reports.value.find((r) => r.month === selectedMonth.value) ?? null);
const isPreviewMonth = computed(() => selectedMonth.value > currentMonth);
const showClassification = computed(() => selectedMonth.value >= currentMonth);
const canGoPrev = computed(() => selectedMonth.value > minMonth);
const canGoNext = computed(() => selectedMonth.value < maxMonth);
const monthTitle = computed(() => { const [y, m] = selectedMonth.value.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; });
const generateLabel = computed(() => {
  if (isPreviewMonth.value) return report.value ? 'Gerar prévia de novo' : 'Gerar prévia';
  return report.value ? 'Gerar de novo' : 'Gerar relatório';
});
const totals = computed(() => {
  const t = report.value?.totals;
  return { fixed: t?.fixed ?? 0, term: t?.term ?? 0, committed: t?.committed ?? 0, variable: t?.variable ?? 0 };
});
const share = computed(() => {
  const all = totals.value.fixed + totals.value.term + totals.value.variable || 1;
  const pct = (v: number) => Math.round((v / all) * 1000) / 10;
  return { fixed: pct(totals.value.fixed), term: pct(totals.value.term), variable: pct(totals.value.variable) };
});
const steps = computed(() => {
  const t = report.value?.timeline ?? [];
  return t.slice(1).map((p, i) => ({ ...p, delta: t[i].committed - p.committed }));
});
const nextDrop = computed(() => steps.value[0] ?? null);
const originLabel = computed(() => {
  const r = report.value;
  if (!r) return '';
  const when = new Date(r.updated_at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
  const who = r.generated_by === 'mcp' ? 'IA externa' : r.generated_by === 'cron' ? 'automático' : 'gerado por você';
  return [r.is_preview ? 'prévia' : null, who, when, r.model ? r.model.split('/').pop() : null].filter(Boolean).join(', ');
});
const summaryHtml = computed(() => DOMPurify.sanitize(marked.parse(report.value?.summary_md || '', { async: false, breaks: true }) as string));

const rows = computed<Row[]>(() => {
  const r = report.value;
  if (!r) return [];
  const fromItem = (i: ReportItem, type: RowType): Row => {
    const left = type === 'term' && i.ends_on ? remaining(r.month, i.ends_on) : null;
    // Total de parcelas do nome do parcelamento ("(12x)"), para a barra de progresso.
    const total = Number((i.label.match(/\((\d+)x\)/) || [])[1]) || null;
    const until = type === 'term' && i.ends_on ? `${monthShort(i.ends_on)}${left ? ` · faltam ${left}` : ''}` : null;
    return {
      key: `${type}|${keyOf(i)}`,
      type,
      label: i.label,
      category: i.category,
      payment: i.payment ?? null,
      avg: i.avg_amount ?? null,
      amount: i.amount,
      until,
      done: total && left && left <= total ? Math.round(((total - left) / total) * 100) : null,
      mobileSide: until ?? (i.avg_amount !== null && i.avg_amount !== undefined ? `média ${num0(i.avg_amount)}` : ''),
    };
  };
  return [
    ...r.items.filter((i) => i.kind === 'fixed').map((i) => fromItem(i, 'fixed')),
    ...r.items.filter((i) => i.kind === 'term').sort((a, b) => (a.ends_on ?? '').localeCompare(b.ends_on ?? '')).map((i) => fromItem(i, 'term')),
    ...(r.to_confirm ?? []).map((i) => fromItem(i, 'pending')),
    ...(r.variable ?? []).map((v) => ({
      key: `variable|${v.category_id}`, type: 'variable' as const, label: v.label, category: v.parent, payment: 'Vários',
      avg: v.avg_amount, amount: v.amount, until: null, done: null, mobileSide: `média ${num0(v.avg_amount)}`,
    })),
  ];
});
const visibleRows = computed(() => (tab.value === 'all' ? rows.value : rows.value.filter((r) => r.type === tab.value)));
// Gastos que variam entram pela média (o que conta no total do mês); "a confirmar" fica fora.
const listTotal = computed(() => visibleRows.value
  .filter((r) => r.type !== 'pending')
  .reduce((sum, r) => sum + (r.type === 'variable' ? (r.avg ?? 0) : r.amount), 0));
const tabs = computed(() => ([
  { id: 'all', label: 'Todos' },
  { id: 'fixed', label: 'Fixos' },
  { id: 'term', label: 'Com prazo' },
  { id: 'variable', label: 'Varia todo mês' },
] as { id: Tab; label: string }[]).map((t) => ({ ...t, count: t.id === 'all' ? rows.value.length : rows.value.filter((r) => r.type === t.id).length })));

const pending = computed(() => candidates.value.filter((c) => !c.status));
const decided = computed(() => candidates.value.filter((c) => !!c.status));

const shiftSelected = (delta: number) => {
  const next = shiftMonth(selectedMonth.value, delta);
  if (next >= minMonth && next <= maxMonth) selectedMonth.value = next;
};

const loadReports = async () => {
  const { data, error } = await supabase
    .from('fixed_expense_reports')
    .select('id, month, generated_by, model, is_preview, items, to_confirm, variable, totals, timeline, summary_md, updated_at')
    .eq('workspace_id', currentWorkspace.value!.id)
    .order('month', { ascending: true });
  if (error) throw error;
  reports.value = (data ?? []) as Report[];
};

const loadCandidates = async () => {
  const { data, error } = await supabase.rpc('get_fixed_expense_candidates', { p_workspace_id: currentWorkspace.value!.id, p_ref_date: currentMonth });
  if (error) throw error;
  candidates.value = (data ?? []) as Candidate[];
};

const load = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    await workspaceStore.ensureRole();
    await Promise.all([loadReports(), loadCandidates()]);
  } catch (err) {
    console.error('Erro ao carregar gastos fixos:', err);
    showError('Não foi possível carregar os gastos fixos.');
  } finally {
    loading.value = false;
  }
};
watch(currentWorkspace, load, { immediate: true });

const generate = async (force: boolean) => {
  generating.value = true;
  try {
    await callEdgeFunction('fixed-expenses-report', { workspaceId: currentWorkspace.value?.id, month: selectedMonth.value, force });
    changedSinceReport.value = false;
    confirmReplace.value = false;
    await loadReports();
    success(isPreviewMonth.value ? 'Prévia gerada.' : 'Relatório gerado.');
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (/IA externa|MCP/i.test(message) && !force) confirmReplace.value = true;
    else showError(message || 'Não foi possível gerar o relatório.');
  } finally {
    generating.value = false;
  }
};

const save = async (rowsToSave: Record<string, unknown>[]) => {
  saving.value = true;
  try {
    const { error } = await supabase.from('fixed_expense_items').upsert(
      rowsToSave.map((r) => ({ ...r, workspace_id: currentWorkspace.value!.id, decided_by: 'user', updated_at: new Date().toISOString() })),
      { onConflict: 'workspace_id,source,source_ref' },
    );
    if (error) throw error;
    changedSinceReport.value = true;
    await loadCandidates();
    return true;
  } catch (err) {
    console.error('Erro ao salvar gasto fixo:', err);
    showError('Não foi possível salvar.');
    return false;
  } finally {
    saving.value = false;
  }
};

const decide = (c: Candidate, status: 'confirmed' | 'dismissed') => save([{
  source: c.source, source_ref: c.source_ref, status, label: c.label, kind: c.kind, category_id: c.category_id,
  expected_amount: null, ends_on: c.kind === 'term' ? c.ends_on : null,
}]);

const reset = async (c: Candidate) => {
  saving.value = true;
  try {
    const { error } = await supabase.from('fixed_expense_items').delete()
      .eq('workspace_id', currentWorkspace.value!.id).eq('source', c.source).eq('source_ref', c.source_ref);
    if (error) throw error;
    changedSinceReport.value = true;
    await loadCandidates();
  } catch (err) {
    console.error('Erro ao desfazer:', err);
    showError('Não foi possível desfazer.');
  } finally {
    saving.value = false;
  }
};

const addManual = async () => {
  if (!manual.label.trim() || manual.amount === null || manual.amount < 0) return;
  const ok = await save([{
    source: 'manual', source_ref: crypto.randomUUID(), status: 'confirmed', label: manual.label.trim(), kind: manual.kind,
    category_id: null, expected_amount: Math.round(manual.amount * 100) / 100,
    ends_on: manual.kind === 'term' && manual.endsOn ? `${manual.endsOn}-01` : null,
  }]);
  if (ok) {
    Object.assign(manual, { label: '', amount: null, kind: 'fixed', endsOn: '' });
    showManual.value = false;
  }
};
</script>

<style scoped>
.summary-md :deep(p) { margin: 0.25rem 0; }
.summary-md :deep(ul) { margin: 0.25rem 0; padding-left: 1.1rem; list-style: disc; }
.summary-md :deep(strong) { font-weight: 600; }
</style>
