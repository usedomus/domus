<template>
  <div class="flex flex-col gap-2">
    <div class="grid grid-cols-7 text-xs text-gray-400 dark:text-gray-500">
      <span v-for="name in WEEKDAY_HEADERS" :key="name" class="px-1">{{ name }}</span>
    </div>
    <div class="grid grid-cols-7" :class="heat ? 'gap-1' : 'border-l border-t border-gray-200 dark:border-white/[0.07]'" role="grid" :aria-label="heat ? 'Mapa de calor' : 'Mês'">
      <template v-for="(week, w) in weeks" :key="w">
        <button
          v-for="(day, d) in week"
          :key="`${w}-${d}`"
          type="button"
          role="gridcell"
          :disabled="!day"
          :aria-selected="day === selected"
          :aria-label="day ? cellLabel(day) : undefined"
          class="relative flex flex-col gap-1 overflow-hidden p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:p-2"
          :class="cellClass(day)"
          :style="heat && day ? heatStyle(day) : undefined"
          @click="day && $emit('select', day)"
        >
          <template v-if="day">
            <div class="flex items-center justify-between gap-1">
              <span
                class="flex h-6 min-w-6 items-center justify-center rounded-full text-xs font-semibold"
                :class="day === today ? 'bg-brand-500 text-gray-900' : heatLevel(day) >= 3 ? 'text-white' : 'text-gray-500 dark:text-gray-400'"
              >{{ Number(day.slice(8, 10)) }}</span>
              <span
                v-if="!heat && net(day) !== null"
                class="hidden truncate text-[11px] font-semibold tabular-nums sm:inline"
                :class="[net(day)! > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-700 dark:text-gray-300', hasPending(day) ? 'border-b border-dashed border-gray-400 opacity-70' : '']"
              >{{ visible ? compact(net(day)!) : '•••' }}</span>
            </div>
            <template v-if="!heat">
              <span
                v-for="chip in chipsOf(day).slice(0, 2)"
                :key="chip.key"
                class="hidden truncate rounded px-1.5 py-0.5 text-[11px] text-gray-700 dark:text-gray-200 lg:block"
                :class="chip.className"
                :style="chip.style"
              >{{ chip.text }}</span>
              <span v-if="chipsOf(day).length > 2" class="hidden text-[11px] text-gray-400 lg:block">+{{ chipsOf(day).length - 2 }}</span>
              <span v-if="chipsOf(day).length" class="mx-auto flex gap-0.5 sm:hidden" aria-hidden="true">
                <span v-if="(eventsByDay[day] || []).length" class="h-1.5 w-1.5 rounded-full" :style="{ background: calendarColors[eventsByDay[day][0].event.calendar_id] || '#a1a1aa' }"></span>
                <span v-if="(itemsByDay[day] || []).length" class="h-1.5 w-1.5 rounded-full" :style="{ background: layerColors[itemsByDay[day][0].layer] }"></span>
              </span>
            </template>
            <span
              v-else-if="(heatValues[day] || 0) > 0"
              class="mt-auto truncate text-[11px] font-semibold tabular-nums sm:text-xs"
              :class="heatLevel(day) >= 3 ? 'text-white' : 'text-gray-700 dark:text-gray-200'"
            >{{ heatText(heatValues[day]) }}</span>
          </template>
        </button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
// Grade do mês. `heat`: cor do dia pela intensidade do gasto (5 tons de um
// matiz só, escala raiz quadrada para um dia enorme não apagar o resto).
import { computed } from 'vue';
import { monthGridWeeks, WEEKDAY_HEADERS, dayMonthLong } from '@/utils/calendarDates';
import { formatBRL } from '@/utils/transactionDisplay';
import { heatRamp } from '@/utils/chartTheme';
import type { TimelineItem, TimelineLayer } from '@/composables/useFinanceTimeline';
import type { EventOccurrence } from '@/utils/calendarEvents';

const props = defineProps<{
  selected: string;
  today: string;
  heat: boolean;
  itemsByDay: Record<string, TimelineItem[]>;
  eventsByDay: Record<string, EventOccurrence[]>;
  calendarColors: Record<string, string>;
  layerColors: Record<TimelineLayer, string>;
  /** Valor do dia no mapa de calor (gasto em R$ ou nº de eventos). */
  heatValues: Record<string, number>;
  heatUnit: 'money' | 'count';
  heatMax: number;
  visible: boolean;
}>();

// Etiquetas do dia: eventos primeiro (cor da agenda), depois dinheiro (cor
// da camada; tracejado = pendente).
const chipsOf = (day: string) => [
  ...(props.eventsByDay[day] || []).map((o) => ({
    key: o.key,
    text: `${o.event.start_time ? o.event.start_time.slice(0, 5) + ' ' : ''}${o.event.title}`,
    className: '',
    style: { background: `${props.calendarColors[o.event.calendar_id] || '#a1a1aa'}29` },
  })),
  ...(props.itemsByDay[day] || []).map((i) => ({
    key: i.key,
    text: i.name,
    className: i.overdue ? 'text-red-700 dark:text-red-300' : '',
    style: i.done
      ? { background: `${props.layerColors[i.layer]}29` }
      : { background: `${props.layerColors[i.layer]}14`, outline: `1px dashed ${props.layerColors[i.layer]}80`, outlineOffset: '-1px' },
  })),
];

const heatText = (value: number) => {
  if (props.heatUnit === 'count') return `${value} ${value === 1 ? 'evento' : 'eventos'}`;
  return props.visible ? compact(value) : '•••';
};

defineEmits<{ select: [day: string] }>();

const weeks = computed(() => monthGridWeeks(props.selected));

const net = (day: string): number | null => {
  const items = props.itemsByDay[day];
  if (!items?.length) return null;
  return items.reduce((sum, i) => sum + i.value, 0);
};
const hasPending = (day: string) => (props.itemsByDay[day] || []).some((i) => !i.done);

const compact = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : value > 0 && !props.heat ? '+' : '';
  const text = abs >= 1000 ? `${(abs / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return `${sign}${text}`;
};

const heatLevel = (day: string) => {
  if (!props.heat) return -1;
  const value = props.heatValues[day] || 0;
  if (value <= 0 || props.heatMax <= 0) return -1;
  return Math.min(4, Math.floor(Math.sqrt(Math.min(1, value / props.heatMax)) * 4.999));
};

const heatStyle = (day: string) => {
  const level = heatLevel(day);
  return level >= 0 ? { background: heatRamp()[level] } : undefined;
};

const cellClass = (day: string | null) => {
  if (props.heat) {
    const base = 'aspect-square rounded-lg sm:aspect-auto sm:h-24';
    if (!day) return `${base} bg-transparent`;
    const ring = day === props.selected ? 'ring-2 ring-brand-500' : '';
    return `${base} ${heatLevel(day) < 0 ? 'bg-white dark:bg-white/[0.03]' : ''} ${ring} cursor-pointer`;
  }
  const base = 'min-h-14 border-b border-r border-gray-200 dark:border-white/[0.07] sm:min-h-24 lg:min-h-28';
  if (!day) return `${base} bg-gray-100 dark:bg-white/[0.015]`;
  return `${base} cursor-pointer ${day === props.selected ? 'bg-brand-50 dark:bg-brand-500/[0.08]' : 'bg-white hover:bg-gray-50 dark:bg-transparent dark:hover:bg-white/[0.03]'}`;
};

const cellLabel = (day: string) => {
  const parts = [dayMonthLong(day)];
  if (props.heat) {
    const value = props.heatValues[day] || 0;
    if (props.heatUnit === 'count') parts.push(`${value} ${value === 1 ? 'evento' : 'eventos'}`);
    else parts.push(value > 0 && props.visible ? `gasto ${formatBRL(value)}` : value > 0 ? 'com gasto' : 'sem gasto');
  } else {
    const events = (props.eventsByDay[day] || []).length;
    const count = (props.itemsByDay[day] || []).length;
    if (events) parts.push(`${events} ${events === 1 ? 'evento' : 'eventos'}`);
    if (count) parts.push(`${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`);
  }
  return parts.join(', ');
};
</script>
