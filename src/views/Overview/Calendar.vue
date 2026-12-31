<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Calendário">
      <template #actions>
        <PageAddButton label="Novo evento" @click="openNewEvent(selected)" />
      </template>
    </PageBreadcrumb>
    <div class="grid grid-cols-1 gap-8 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
      <!-- Lateral (desktop): mês pequeno e camadas ("Novo evento" fica no PageBreadcrumb) -->
      <aside class="hidden flex-col gap-6 lg:flex">

        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between text-sm font-semibold text-gray-900 dark:text-white">
            <span>{{ monthYearLabel(miniMonth) }}</span>
            <span class="flex gap-1">
              <button type="button" class="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.05] dark:hover:text-gray-200" aria-label="Mês anterior" @click="miniMonth = addMonths(miniMonth, -1)">‹</button>
              <button type="button" class="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.05] dark:hover:text-gray-200" aria-label="Próximo mês" @click="miniMonth = addMonths(miniMonth, 1)">›</button>
            </span>
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center text-[11px]">
            <span v-for="name in WEEKDAY_HEADERS" :key="name" class="py-1 text-gray-400 dark:text-gray-500">{{ name.charAt(0) }}</span>
            <template v-for="(week, w) in miniWeeks" :key="w">
              <button
                v-for="(day, d) in week"
                :key="`${w}-${d}`"
                type="button"
                :disabled="!day"
                class="h-7 rounded-full tabular-nums transition-colors"
                :class="miniDayClass(day)"
                :aria-label="day ? dayMonthLong(day) : undefined"
                @click="day && selectDay(day)"
              >{{ day ? Number(day.slice(8, 10)) : '' }}</button>
            </template>
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <span class="text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">Domus</span>
          <LayerToggle
            v-for="cal in localCalendars"
            :key="cal.id"
            :model-value="!hiddenCalendars.includes(cal.id)"
            :label="cal.name"
            :color="cal.color"
            @update:model-value="toggleCalendar(cal.id)"
          />
        </div>

        <div v-for="account in agenda.googleAccounts.value" :key="account.id" class="flex flex-col gap-1.5">
          <span class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
            <span class="truncate normal-case tracking-normal" :title="account.google_email">{{ account.google_email }}</span>
            <span v-if="account.status === 'error'" class="shrink-0 rounded bg-red-50 px-1 text-[10px] text-red-600 dark:bg-red-500/[0.12] dark:text-red-400" :title="account.last_error || ''">reconectar</span>
          </span>
          <LayerToggle
            v-for="cal in googleCalendarsOf(account.id)"
            :key="cal.id"
            :model-value="!hiddenCalendars.includes(cal.id)"
            :label="cal.name"
            :color="cal.color"
            @update:model-value="toggleCalendar(cal.id)"
          />
          <span v-if="!googleCalendarsOf(account.id).length" class="text-xs text-gray-400 dark:text-gray-500">Nenhuma agenda escolhida</span>
        </div>

        <div class="flex flex-col gap-1">
          <button type="button" class="inline-flex items-center gap-1.5 self-start text-xs font-medium text-brand-600 hover:underline dark:text-brand-400" @click="showCalendarsModal = true"><ActionIcon name="settings" size="sm" />Gerenciar agendas e Google</button>
          <button
            v-if="agenda.googleAccounts.value.length"
            type="button"
            class="self-start text-xs text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-200"
            :disabled="syncingGoogle"
            @click="syncGoogleNow"
          >{{ syncingGoogle ? 'Sincronizando…' : 'Sincronizar Google agora' }}</button>
        </div>

        <div class="flex flex-col gap-1.5">
          <span class="text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">Financeiro</span>
          <LayerToggle
            v-for="layer in LAYERS"
            :key="layer.id"
            v-model="layers[layer.id]"
            :label="layer.label"
            :color="layerColors[layer.id]"
          />
        </div>
      </aside>

      <section class="flex min-w-0 flex-col gap-4">
        <!-- Barra: navegação + visão (título e "ocultar saldos" ficam no PageBreadcrumb) -->
        <div class="flex flex-wrap items-center gap-2 sm:gap-3">
          <div class="flex h-10 items-center rounded-lg border border-gray-300 bg-white dark:border-white/[0.1] dark:bg-transparent">
            <button type="button" class="flex h-full w-9 items-center justify-center text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white" :aria-label="`${stepLabel} anterior`" @click="step(-1)">‹</button>
            <span class="min-w-[9.5rem] px-1 text-center text-sm font-semibold text-gray-900 dark:text-white">{{ periodLabel }}</span>
            <button type="button" class="flex h-full w-9 items-center justify-center text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white" :aria-label="`Próximo ${stepLabel.toLowerCase()}`" @click="step(1)">›</button>
          </div>
          <button type="button" class="inline-flex items-center gap-2 h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-white/[0.1] dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/[0.04] justify-center" @click="selectDay(today)"><ActionIcon name="today" size="sm" />Hoje</button>
          <span class="flex-1"></span>
          <div role="tablist" aria-label="Visão" class="flex w-full gap-1 rounded-lg border border-gray-200 bg-gray-200/70 p-1 dark:border-white/[0.07] dark:bg-white/[0.03] sm:w-auto">
            <button
              v-for="option in VIEWS"
              :key="option.id"
              type="button"
              role="tab"
              :aria-selected="view === option.id"
              class="h-8 flex-1 rounded-md px-3 text-sm transition-colors sm:flex-none"
              :class="view === option.id ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-white/[0.1] dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'"
              @click="view = option.id"
            >{{ option.label }}</button>
          </div>
        </div>

        <!-- Camadas (celular) -->
        <div class="-mt-1 flex flex-wrap gap-2 lg:hidden">
          <LayerToggle
            v-for="cal in shownCalendars"
            :key="cal.id"
            variant="pill"
            :model-value="!hiddenCalendars.includes(cal.id)"
            :label="cal.name"
            :color="cal.color"
            @update:model-value="toggleCalendar(cal.id)"
          />
          <LayerToggle
            v-for="layer in LAYERS"
            :key="layer.id"
            v-model="layers[layer.id]"
            variant="pill"
            :label="layer.label"
            :color="layerColors[layer.id]"
          />
          <button type="button" class="inline-flex items-center gap-1.5 h-8 px-2 text-xs font-medium text-brand-600 dark:text-brand-400" @click="showCalendarsModal = true"><ActionIcon name="settings" size="sm" />Agendas…</button>
        </div>

        <!-- Faixa do período -->
        <section aria-label="Resumo do período" class="grid grid-cols-2 border-y border-gray-200 dark:border-white/[0.07] sm:grid-cols-4">
          <div v-for="(stat, i) in stats" :key="stat.label" class="flex flex-col gap-0.5 py-3" :class="statCellClass(i)">
            <span class="text-xs text-gray-500 dark:text-gray-400">{{ stat.label }}</span>
            <span class="text-base font-semibold tabular-nums sm:text-lg" :class="stat.tone">{{ stat.value }}</span>
          </div>
        </section>

        <p v-if="loadError" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/[0.1] dark:text-red-300">
          {{ loadError }}
          <button type="button" class="inline-flex items-center gap-1.5 ml-2 font-semibold underline" @click="reloadAll"><ActionIcon name="sync" size="sm" />Tentar de novo</button>
        </p>

        <div v-if="!timeline.data.value && timeline.loading.value" class="h-96 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.03]" aria-busy="true" aria-label="Carregando calendário"></div>

        <div v-else-if="timeline.data.value" :class="{ 'opacity-60 transition-opacity': timeline.loading.value || agenda.loading.value }">
          <!-- Agenda -->
          <CalendarDayList
            v-if="view === 'agenda'"
            :days="visibleDays"
            :items-by-day="itemsByDay"
            :events-by-day="eventsByDay"
            :calendars-by-id="calendarsById"
                :layer-colors="layerColors"
            :balances="balances"
            :today="today"
            :visible="visible"
            :overdue="visibleDays.includes(today) ? overdueItems : []"
            :busy-id="busyId"
            @mark-done="markDone"
            @select="openDay"
            @open-event="openEvent"
          />

          <!-- Semana: grade de horas no computador, lista no celular -->
          <template v-else-if="view === 'week'">
            <div class="hidden lg:block">
              <CalendarWeekGrid
                :days="visibleDays"
                :items-by-day="itemsByDay"
                :events-by-day="eventsByDay"
                :calendars-by-id="calendarsById"
                :layer-colors="layerColors"
                :balances="balances"
                :today="today"
                :visible="visible"
                @select="openDay"
                @open-event="openEvent"
                @create="openNewEvent"
              />
            </div>
            <div class="lg:hidden">
              <CalendarDayList
                show-empty
                :days="visibleDays"
                :items-by-day="itemsByDay"
                :events-by-day="eventsByDay"
                :calendars-by-id="calendarsById"
                :layer-colors="layerColors"
                :balances="balances"
                :today="today"
                :visible="visible"
                :overdue="visibleDays.includes(today) ? overdueItems : []"
                :busy-id="busyId"
                @mark-done="markDone"
                @select="openDay"
                @open-event="openEvent"
              />
            </div>
          </template>

          <!-- Mês e Calor: grade + painel do dia -->
          <div v-else class="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
            <div class="flex min-w-0 flex-col gap-3">
              <CalendarMonthGrid
                :selected="selected"
                :today="today"
                :heat="view === 'heat'"
                :items-by-day="itemsByDay"
                :events-by-day="eventsByDay"
                :calendar-colors="calendarColors"
                :layer-colors="layerColors"
                :heat-values="heatValues"
                :heat-unit="heatMetric === 'eventos' ? 'count' : 'money'"
                :heat-max="heatMax"
                :visible="visible"
                @select="selected = $event"
              />
              <div v-if="view === 'heat'" class="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-gray-500 dark:text-gray-400">
                <span>{{ heatMetric === 'eventos' ? 'Eventos no dia' : 'Gasto no dia' }}</span>
                <span class="flex gap-0.5" aria-hidden="true">
                  <span v-for="color in heatRampColors" :key="color" class="h-2.5 w-5 rounded-sm" :style="{ background: color }"></span>
                </span>
                <span class="tabular-nums">até {{ heatMaxLabel }}</span>
                <span class="flex-1"></span>
                <template v-if="heatMetric === 'gasto'">
                  <span>Escala</span>
                  <div class="flex gap-1 rounded-md border border-gray-200 bg-gray-50 p-0.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
                    <button
                      v-for="option in HEAT_SCALES"
                      :key="option.id"
                      type="button"
                      :aria-pressed="heatScale === option.id"
                      class="h-7 rounded px-2.5"
                      :class="heatScale === option.id ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-white/[0.1] dark:text-white' : 'hover:text-gray-800 dark:hover:text-gray-200'"
                      @click="heatScale = option.id"
                    >{{ option.label }}</button>
                  </div>
                </template>
                <div class="flex gap-1 rounded-md border border-gray-200 bg-gray-50 p-0.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
                  <button
                    v-for="option in HEAT_METRICS"
                    :key="option.id"
                    type="button"
                    :aria-pressed="heatMetric === option.id"
                    class="h-7 rounded px-2.5"
                    :class="heatMetric === option.id ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-white/[0.1] dark:text-white' : 'hover:text-gray-800 dark:hover:text-gray-200'"
                    @click="heatMetric = option.id"
                  >{{ option.label }}</button>
                </div>
              </div>
              <p v-else class="text-xs text-gray-400 dark:text-gray-500">No canto do dia: quanto entra ou sai (sublinhado tracejado = tem pendente). Etiquetas coloridas: eventos.</p>
            </div>

            <!-- Painel do dia -->
            <aside class="flex flex-col gap-3" aria-live="polite">
              <div class="flex flex-col">
                <span class="text-sm capitalize text-gray-500 dark:text-gray-400">{{ weekdayLong(selected) }}</span>
                <span class="text-xl font-semibold text-gray-900 dark:text-white">{{ dayMonthLong(selected) }}</span>
                <span class="text-xs tabular-nums text-gray-500 dark:text-gray-400">{{ selectedSubtitle }}</span>
              </div>
              <!-- Somatório do dia selecionado: fica fora da rolagem, sempre visível. -->
              <div v-if="selectedTotals.count > 0" class="grid grid-cols-2 gap-2 text-sm">
                <div class="flex flex-col rounded-lg border border-gray-200 px-3 py-2 dark:border-white/[0.07]">
                  <span class="text-xs text-gray-500 dark:text-gray-400">Receitas do dia</span>
                  <span class="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{{ mask(selectedTotals.income) }}</span>
                </div>
                <div class="flex flex-col rounded-lg border border-gray-200 px-3 py-2 dark:border-white/[0.07]">
                  <span class="text-xs text-gray-500 dark:text-gray-400">Despesas do dia</span>
                  <span class="font-semibold tabular-nums text-gray-900 dark:text-white">{{ mask(selectedTotals.expense) }}</span>
                </div>
              </div>
              <!-- Muita coisa no dia: a lista rola dentro do painel em vez de esticar a página. -->
              <div class="flex max-h-[28rem] flex-col gap-3 overflow-y-auto pr-1">
              <div v-if="(eventsByDay[selected] || []).length" class="flex flex-col">
                <CalendarEventItem
                  v-for="o in eventsByDay[selected]"
                  :key="o.key"
                  :occurrence="o"
                  :color="calendarsById[o.event.calendar_id]?.color || '#a1a1aa'"
                  :calendar-name="calendarsById[o.event.calendar_id]?.name || ''"
                  @open="openEvent"
                />
              </div>
              <div v-if="selected === today && overdueItems.length" class="flex flex-col">
                <span class="text-xs font-semibold text-red-600 dark:text-red-400">Atrasadas</span>
                <CalendarItemRow v-for="item in overdueItems" :key="item.key" :item="item" :color="layerColors[item.layer]" :visible="visible" :busy="busyId === item.txId" @mark-done="markDone" />
              </div>
              <div class="flex flex-col divide-y divide-gray-100 dark:divide-white/[0.06]">
                <CalendarItemRow v-for="item in itemsByDay[selected] || []" :key="item.key" :item="item" :color="layerColors[item.layer]" :visible="visible" :busy="busyId === item.txId" @mark-done="markDone" />
              </div>
              <p v-if="!(itemsByDay[selected] || []).length && !(eventsByDay[selected] || []).length" class="text-sm text-gray-500 dark:text-gray-400">Nada neste dia.</p>
              </div>
              <div class="grid grid-cols-3 gap-2">
                <button type="button" :class="PANEL_BUTTON" @click="openNewEvent(selected)"><ActionIcon name="plus" size="sm" />Evento</button>
                <button type="button" :class="PANEL_BUTTON" @click="openNew('expense')"><ActionIcon name="plus" size="sm" />Despesa</button>
                <button type="button" :class="PANEL_BUTTON" @click="openNew('income')"><ActionIcon name="plus" size="sm" />Receita</button>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </div>
  </AdminLayout>

  <Teleport to="body">
    <TransactionModal
      :is-open="showTransactionModal"
      :initial-type="newType"
      :initial-date="selected"
      :allowed-methods="['account']"
      @close="showTransactionModal = false"
      @save="onTransactionSaved"
    />
    <EventModal
      :show="showEventModal"
      :calendars="agenda.calendars.value"
      :event="editingEvent"
      :initial-day="eventDay"
      :initial-time="eventTime"
      :google-accounts="agenda.googleAccounts.value"
      :occurrence-day="editingEvent ? eventDay : null"
      @close="showEventModal = false"
      @saved="onEventSaved"
    />
    <CalendarsModal
      :show="showCalendarsModal"
      :calendars="agenda.calendars.value"
      :save-calendar="saveCalendar"
      :delete-calendar="deleteCalendar"
      :layers="LAYERS"
      :layer-colors="layerColors"
      :google-accounts="agenda.googleAccounts.value"
      :embedded="isEmbedded"
      :connect-google="connectGoogle"
      :sync-google="syncGoogleAccount"
      :disconnect-google="disconnectGoogle"
      :set-calendar-enabled="agenda.setCalendarEnabled"
      :set-calendar-writable="agenda.setCalendarWritable"
      :set-default-calendar="agenda.setDefaultCalendar"
      @update:layer-colors="setLayerColors"
      @close="showCalendarsModal = false"
    />
  </Teleport>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { useQuickCreate } from '@/composables/useQuickCreate';
// Calendário: eventos do Domus + linha do tempo financeira em quatro visões
// (Agenda, Semana, Mês e Calor). Visão, camadas, agendas ocultas e escala do
// calor ficam guardadas no navegador.
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import CalendarMonthGrid from '@/components/calendar/CalendarMonthGrid.vue';
import CalendarDayList from '@/components/calendar/CalendarDayList.vue';
import CalendarWeekGrid from '@/components/calendar/CalendarWeekGrid.vue';
import CalendarItemRow from '@/components/calendar/CalendarItemRow.vue';
import CalendarEventItem from '@/components/calendar/CalendarEventItem.vue';
import EventModal from '@/components/calendar/EventModal.vue';
import CalendarsModal from '@/components/calendar/CalendarsModal.vue';
import LayerToggle from '@/components/calendar/LayerToggle.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import { useFinanceTimeline, type TimelineItem, type TimelineLayer } from '@/composables/useFinanceTimeline';
import { useCalendarEvents } from '@/composables/useCalendarEvents';
import { useToast } from '@/composables/useToast';
import { useEmbedded } from '@/composables/useEmbedded';
import { supabase } from '@/lib/supabase';
import { toDayKey } from '@/utils/dateRange';
import { dayKeysBetween } from '@/utils/dashboardProjection';
import { formatBRL } from '@/utils/transactionDisplay';
import { heatRamp } from '@/utils/chartTheme';
const heatRampColors = computed(() => heatRamp());
import { expandOccurrences, type CalendarEventRow, type CalendarRow, type EventOccurrence } from '@/utils/calendarEvents';
import {
  addDays, addMonths, monthStartKey, monthEndKey, weekStartKey, monthGridWeeks, monthYearLabel,
  rangeLabel, weekdayLong, dayMonthLong, WEEKDAY_HEADERS,
} from '@/utils/calendarDates';

type View = 'agenda' | 'week' | 'month' | 'heat';
type HeatScale = 'mes' | 'hist';
type HeatMetric = 'gasto' | 'eventos';

const VIEWS: { id: View; label: string }[] = [
  { id: 'agenda', label: 'Agenda' },
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mês' },
  { id: 'heat', label: 'Calor' },
];
const LAYERS: { id: TimelineLayer; label: string }[] = [
  { id: 'conta', label: 'Contas e receitas' },
  { id: 'cartao', label: 'Compras no cartão' },
  { id: 'fatura', label: 'Faturas' },
];
const HEAT_SCALES: { id: HeatScale; label: string }[] = [
  { id: 'mes', label: 'Mês' },
  { id: 'hist', label: 'Histórico' },
];
const HEAT_METRICS: { id: HeatMetric; label: string }[] = [
  { id: 'gasto', label: 'Gastos' },
  { id: 'eventos', label: 'Eventos' },
];
const AGENDA_DAYS = 14;
const STORAGE_KEY = 'domus.calendar.prefs';
const PANEL_BUTTON = 'flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-700 hover:bg-gray-50 dark:border-white/[0.1] dark:bg-transparent dark:text-gray-200 dark:hover:bg-white/[0.04]';

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { showBalances } = useBalanceVisibility();
const toast = useToast();
const timeline = useFinanceTimeline();
const agenda = useCalendarEvents();
const { isEmbedded } = useEmbedded();
const route = useRoute();
const router = useRouter();

// ─── Preferências (navegador) ───────────────────────────────────────────────
const readPrefs = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
};
const prefs = readPrefs();
const view = ref<View>(VIEWS.some((v) => v.id === prefs.view) ? prefs.view : 'month');
const layers = ref<Record<TimelineLayer, boolean>>({ conta: true, cartao: true, fatura: true, ...(prefs.layers || {}) });
const heatScale = ref<HeatScale>(prefs.heatScale === 'hist' ? 'hist' : 'mes');
const heatMetric = ref<HeatMetric>(prefs.heatMetric === 'eventos' ? 'eventos' : 'gasto');
const hiddenCalendars = ref<string[]>(Array.isArray(prefs.hiddenCalendars) ? prefs.hiddenCalendars : []);
watch([view, layers, heatScale, heatMetric, hiddenCalendars], () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      view: view.value, layers: layers.value, heatScale: heatScale.value, heatMetric: heatMetric.value,
      hiddenCalendars: hiddenCalendars.value,
    }));
  } catch {
    // Navegador sem storage (aba privada): só não lembra a escolha.
  }
}, { deep: true });
// Cores das camadas do Financeiro: compartilhadas no workspace (tabela
// workspace_calendar_prefs), não mais por navegador.
const { layerColors } = agenda;
const setLayerColors = async (colors: Record<TimelineLayer, string>) => {
  if (!currentWorkspace.value) return;
  try {
    await agenda.saveLayerColors(currentWorkspace.value.id, colors);
  } catch (err: any) {
    toast.error(err?.message || 'Não foi possível salvar a cor.');
  }
};

const toggleCalendar = (id: string) => {
  hiddenCalendars.value = hiddenCalendars.value.includes(id)
    ? hiddenCalendars.value.filter((c) => c !== id)
    : [...hiddenCalendars.value, id];
};

// ─── Valores ocultos ────────────────────────────────────────────────────────
const visible = computed(() => showBalances.value);
const mask = (value: number) => (visible.value ? formatBRL(value) : '••••••');

// ─── Datas ──────────────────────────────────────────────────────────────────
const today = ref(toDayKey(new Date()));
const selected = ref(today.value);
const miniMonth = ref(today.value);
watch(selected, (day) => { miniMonth.value = day; });

const range = computed(() => {
  if (view.value === 'week') {
    const start = weekStartKey(selected.value);
    return { start, end: addDays(start, 6) };
  }
  if (view.value === 'agenda') return { start: selected.value, end: addDays(selected.value, AGENDA_DAYS - 1) };
  return { start: monthStartKey(selected.value), end: monthEndKey(selected.value) };
});
const visibleDays = computed(() => dayKeysBetween(range.value.start, range.value.end));

const periodLabel = computed(() => {
  if (view.value === 'month' || view.value === 'heat') return monthYearLabel(selected.value);
  return rangeLabel(range.value.start, range.value.end);
});
const stepLabel = computed(() => (view.value === 'week' ? 'Semana' : view.value === 'agenda' ? 'Período' : 'Mês'));

const step = (direction: 1 | -1) => {
  if (view.value === 'week') selected.value = addDays(selected.value, 7 * direction);
  else if (view.value === 'agenda') selected.value = addDays(selected.value, AGENDA_DAYS * direction);
  else selected.value = addMonths(selected.value, direction);
};

const selectDay = (day: string) => {
  today.value = toDayKey(new Date());
  selected.value = day;
};

// Clicar num dia na Agenda/Semana abre o dia no Mês.
const openDay = (day: string) => {
  selected.value = day;
  view.value = 'month';
};

const miniWeeks = computed(() => monthGridWeeks(miniMonth.value));
const miniDayClass = (day: string | null) => {
  if (!day) return '';
  if (day === today.value) return 'bg-brand-500 font-bold text-gray-900';
  const inRange = day >= range.value.start && day <= range.value.end;
  if (day === selected.value) return 'bg-gray-200 font-semibold text-gray-900 dark:bg-white/[0.12] dark:text-white';
  return inRange ? 'text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-white/[0.06]' : 'text-gray-400 hover:bg-gray-100 dark:text-gray-500 dark:hover:bg-white/[0.06]';
};

// ─── Dados ──────────────────────────────────────────────────────────────────
// Dinheiro recarrega só quando muda o conjunto de meses (carregado por meses
// inteiros); eventos, a cada período visível.
const spanKey = computed(() => `${monthStartKey(range.value.start)}|${monthStartKey(range.value.end)}`);
const eventsError = ref<string | null>(null);
const loadError = computed(() => timeline.error.value || eventsError.value);

const reloadMoney = () => {
  if (!currentWorkspace.value) return;
  today.value = toDayKey(new Date());
  void timeline.load(currentWorkspace.value.id, range.value.start, range.value.end, today.value);
};
const reloadEvents = async () => {
  if (!currentWorkspace.value) return;
  eventsError.value = null;
  try {
    await agenda.loadEvents(currentWorkspace.value.id, range.value.start, range.value.end);
  } catch (err: any) {
    console.error('Erro ao carregar eventos:', err);
    eventsError.value = err?.message || 'Não deu pra carregar os eventos.';
  }
};
const loadCalendars = async () => {
  if (!currentWorkspace.value) return;
  try {
    await Promise.all([agenda.loadCalendars(currentWorkspace.value.id), agenda.loadLayerColors(currentWorkspace.value.id)]);
    void syncIfStale();
  } catch (err: any) {
    console.error('Erro ao carregar agendas:', err);
    eventsError.value = err?.message || 'Não deu pra carregar as agendas.';
  }
};
const reloadAll = () => {
  void loadCalendars();
  reloadMoney();
  void reloadEvents();
};

watch([spanKey, () => currentWorkspace.value?.id], reloadMoney, { immediate: true });
watch([() => range.value.start, () => range.value.end, () => currentWorkspace.value?.id], reloadEvents, { immediate: true });
watch(() => currentWorkspace.value?.id, loadCalendars, { immediate: true });

const localCalendars = computed(() => agenda.calendars.value.filter((c) => c.source === 'local'));
const googleCalendarsOf = (accountId: string) => agenda.calendars.value.filter((c) => c.google_account_id === accountId && c.enabled);
// Agendas que podem aparecer: do Domus + do Google ligadas.
const shownCalendars = computed(() => agenda.calendars.value.filter((c) => c.source === 'local' || c.enabled));

const calendarsById = computed(() => {
  const map: Record<string, CalendarRow> = {};
  agenda.calendars.value.forEach((c) => { map[c.id] = c; });
  return map;
});
const calendarColors = computed(() => {
  const map: Record<string, string> = {};
  agenda.calendars.value.forEach((c) => { map[c.id] = c.color; });
  return map;
});

const eventsByDay = computed(() => {
  const map: Record<string, EventOccurrence[]> = {};
  const enabled = new Set(shownCalendars.value.map((c) => c.id));
  const shown = agenda.events.value.filter((e) => enabled.has(e.calendar_id) && !hiddenCalendars.value.includes(e.calendar_id));
  expandOccurrences(shown, range.value.start, range.value.end).forEach((o) => {
    (map[o.day] ||= []).push(o);
  });
  return map;
});

const itemsByDay = computed(() => {
  const map: Record<string, TimelineItem[]> = {};
  (timeline.data.value?.items || []).forEach((item) => {
    if (!layers.value[item.layer]) return;
    (map[item.day] ||= []).push(item);
  });
  Object.values(map).forEach((list) => list.sort((a, b) => Number(a.done) - Number(b.done) || a.value - b.value));
  return map;
});

const overdueItems = computed(() => (timeline.data.value?.overdue || []).filter((i) => layers.value[i.layer]));

const balances = computed(() => {
  const data = timeline.data.value;
  const map: Record<string, number | null> = {};
  if (!data) return map;
  data.days.forEach((day, i) => {
    map[day] = day <= today.value ? data.series.actual[i] : data.series.projected[i];
  });
  return map;
});

const spendByDay = computed(() => {
  const map: Record<string, number> = {};
  Object.entries(timeline.data.value?.spend || {}).forEach(([day, s]) => {
    map[day] = (layers.value.conta ? s.conta : 0) + (layers.value.cartao ? s.cartao : 0);
  });
  return map;
});

// ─── Mapa de calor ──────────────────────────────────────────────────────────
// O mapa mostra o gasto total do dia (conta + cartão): as camadas do Financeiro
// filtram só as listas do calendário, não a intensidade do mapa.
const totalSpendByDay = computed(() => {
  const map: Record<string, number> = {};
  Object.entries(timeline.data.value?.spend || {}).forEach(([day, s]) => { map[day] = s.conta + s.cartao; });
  return map;
});

const historyMax = ref(0);
const loadHistoryMax = async () => {
  if (!currentWorkspace.value) return;
  try {
    const { data, error } = await supabase.rpc('get_daily_expense_minmax', { p_workspace_id: currentWorkspace.value.id }).single();
    if (error) throw error;
    historyMax.value = Number((data as any)?.max_total) || 0;
  } catch (err) {
    console.error('Erro ao carregar escala histórica do calendário:', err);
  }
};
watch(() => currentWorkspace.value?.id, loadHistoryMax, { immediate: true });

const heatValues = computed(() => {
  if (heatMetric.value === 'gasto') return totalSpendByDay.value;
  const map: Record<string, number> = {};
  Object.entries(eventsByDay.value).forEach(([day, list]) => { map[day] = list.length; });
  return map;
});

const heatMax = computed(() => {
  if (heatMetric.value === 'gasto' && heatScale.value === 'hist' && historyMax.value > 0) return historyMax.value;
  const month = selected.value.slice(0, 7);
  return Object.entries(heatValues.value).reduce((max, [day, v]) => (day.startsWith(month) ? Math.max(max, v) : max), 0);
});

const heatMaxLabel = computed(() => {
  if (heatMetric.value === 'eventos') return `${heatMax.value} ${heatMax.value === 1 ? 'evento' : 'eventos'}`;
  return `${mask(heatMax.value)}${heatScale.value === 'hist' ? ' (95% dos dias)' : ''}`;
});

// ─── Faixa do período ───────────────────────────────────────────────────────
const stats = computed(() => {
  const days = visibleDays.value;
  const withBalance = days.filter((d) => balances.value[d] !== null && balances.value[d] !== undefined);
  const includesToday = days.includes(today.value);
  const balanceDay = includesToday ? today.value : withBalance[withBalance.length - 1];
  const balance = balanceDay ? balances.value[balanceDay] ?? 0 : 0;
  let min = { value: Infinity, day: '' };
  withBalance.forEach((d) => {
    const v = balances.value[d] as number;
    if (v < min.value) min = { value: v, day: d };
  });
  // No Calor o gasto do período é o mesmo do mapa (sem filtro de camada).
  const spendSource = view.value === 'heat' ? totalSpendByDay.value : spendByDay.value;
  const spend = days.reduce((sum, d) => sum + (spendSource[d] || 0), 0);
  const events = days.reduce((sum, d) => sum + (eventsByDay.value[d] || []).length, 0);
  const redIf = (v: number) => (v < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white');
  return [
    { label: includesToday ? 'Saldo hoje' : `Saldo em ${balanceDay ? balanceDay.slice(8, 10) + '/' + balanceDay.slice(5, 7) : '—'}`, value: mask(balance), tone: redIf(balance) },
    { label: 'Menor saldo', value: min.day ? `${mask(min.value)} · ${min.day.slice(8, 10)}/${min.day.slice(5, 7)}` : '—', tone: min.value < 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-300' },
    { label: 'Gasto no período', value: mask(spend), tone: 'text-gray-900 dark:text-white' },
    { label: 'Eventos no período', value: String(events), tone: 'text-gray-900 dark:text-white' },
  ];
});
const statCellClass = (i: number) => [
  i % 2 === 1 ? 'border-l border-gray-200 pl-4 dark:border-white/[0.07]' : 'pr-4',
  i >= 2 ? 'border-t border-gray-200 dark:border-white/[0.07] sm:border-t-0' : '',
  i === 2 ? 'sm:border-l sm:pl-4' : '',
];

// Receitas e despesas dos lançamentos listados no dia selecionado (respeita as
// camadas). Fatura não entra: a compra no cartão já conta no dia em que foi feita.
const selectedTotals = computed(() => {
  let income = 0;
  let expense = 0;
  let count = 0;
  (itemsByDay.value[selected.value] || []).forEach((item) => {
    if (item.layer === 'fatura') return;
    count += 1;
    if (item.value > 0) income += item.value;
    else expense += Math.abs(item.value);
  });
  return { income: Math.round(income * 100) / 100, expense: Math.round(expense * 100) / 100, count };
});

const selectedSubtitle = computed(() => {
  const parts: string[] = [];
  const balance = balances.value[selected.value];
  if (balance !== null && balance !== undefined) parts.push(`${selected.value > today.value ? 'Saldo previsto' : 'Saldo'} ${mask(balance)}`);
  const spend = spendByDay.value[selected.value] || 0;
  if (spend > 0) parts.push(`gasto ${mask(spend)}`);
  return parts.join(' · ');
});

// ─── Ações: dinheiro ────────────────────────────────────────────────────────
const busyId = ref<string | null>(null);
const markDone = async (item: TimelineItem) => {
  if (!item.txId || busyId.value) return;
  busyId.value = item.txId;
  try {
    await timeline.markDone(item.txId);
    toast.success(item.value > 0 ? 'Receita marcada como recebida hoje.' : 'Despesa marcada como paga hoje.');
    reloadMoney();
  } catch (err: any) {
    toast.error(err?.message || 'Não foi possível efetivar.');
  } finally {
    busyId.value = null;
  }
};

const showTransactionModal = ref(false);
const newType = ref<'income' | 'expense'>('expense');
const openNew = (type: 'income' | 'expense') => {
  newType.value = type;
  showTransactionModal.value = true;
};
const onTransactionSaved = () => {
  showTransactionModal.value = false;
  reloadMoney();
};

// ─── Ações: eventos e agendas ───────────────────────────────────────────────
const showEventModal = ref(false);
const editingEvent = ref<CalendarEventRow | null>(null);
const eventDay = ref(today.value);
const eventTime = ref<string | null>(null);

const openNewEvent = (day: string, time: string | null = null) => {
  editingEvent.value = null;
  eventDay.value = day;
  eventTime.value = time;
  showEventModal.value = true;
};
const openEvent = (occurrence: EventOccurrence) => {
  editingEvent.value = occurrence.event;
  eventDay.value = occurrence.day;
  eventTime.value = null;
  showEventModal.value = true;
};
const onEventSaved = () => {
  showEventModal.value = false;
  void reloadEvents();
  reloadMoney();
};

const showCalendarsModal = ref(false);
const saveCalendar = async (calendar: { id?: string; name: string; color: string }) => {
  if (!currentWorkspace.value) return;
  await agenda.saveCalendar(currentWorkspace.value.id, calendar);
};
// ─── Google Agenda ──────────────────────────────────────────────────────────
const SYNC_STALE_MINUTES = 15;
const syncingGoogle = ref(false);

const connectGoogle = async () => {
  if (!currentWorkspace.value) return;
  await agenda.connectGoogle(currentWorkspace.value.id, '/calendar');
};

const syncGoogleAccount = async (accountId?: string) => {
  if (!currentWorkspace.value) return;
  const { results } = await agenda.syncGoogle(currentWorkspace.value.id, accountId);
  await agenda.loadCalendars(currentWorkspace.value.id);
  await reloadEvents();
  const failed = (results || []).find((r) => !r.ok);
  if (failed) throw new Error(failed.error || 'Falha ao sincronizar com o Google.');
};

const syncGoogleNow = async () => {
  syncingGoogle.value = true;
  try {
    await syncGoogleAccount();
    toast.success('Google Agenda sincronizado.');
  } catch (err: any) {
    toast.error(err?.message || 'Não foi possível sincronizar com o Google.');
  } finally {
    syncingGoogle.value = false;
  }
};

const disconnectGoogle = async (accountId: string) => {
  if (!currentWorkspace.value) return;
  await agenda.disconnectGoogle(currentWorkspace.value.id, accountId);
  await reloadEvents();
  toast.success('Conta Google desconectada.');
};

// Ao abrir: sincroniza em segundo plano se a última vez foi há mais de 15 min.
const syncIfStale = async () => {
  const stale = agenda.googleAccounts.value.some((a) =>
    a.status === 'active' && (!a.last_synced_at || Date.now() - new Date(a.last_synced_at).getTime() > SYNC_STALE_MINUTES * 60_000));
  if (!stale || syncingGoogle.value) return;
  syncingGoogle.value = true;
  try {
    await syncGoogleAccount();
  } catch (err) {
    console.error('Sincronização automática do Google falhou:', err);
  } finally {
    syncingGoogle.value = false;
  }
};

// Link vindo de fora (ex.: "Próximos dias" do Resumo): ?day=YYYY-MM-DD abre a
// Agenda naquele dia.
onMounted(() => {
  const day = route.query.day;
  if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    selected.value = day;
    view.value = 'agenda';
    const query = { ...route.query };
    delete query.day;
    void router.replace({ query });
  }
});

// Volta do consentimento do Google: ?google=connected|cancelled|error.
onMounted(() => {
  const result = route.query.google;
  if (!result) return;
  if (result === 'connected') toast.success('Conta Google conectada. As agendas já aparecem aqui.');
  else if (result === 'cancelled') toast.warning('Conexão com o Google cancelada.');
  else toast.error('Não foi possível conectar a conta Google. Tente de novo.');
  const query = { ...route.query };
  delete query.google;
  void router.replace({ query });
});

const deleteCalendar = async (id: string) => {
  if (!currentWorkspace.value) return;
  await agenda.deleteCalendar(currentWorkspace.value.id, id);
  hiddenCalendars.value = hiddenCalendars.value.filter((c) => c !== id);
  void reloadEvents();
};

// "+" do menu (Novo evento): evento para hoje.
useQuickCreate(() => openNewEvent(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })));
</script>
