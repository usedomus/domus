<template>
  <BaseModal :show="show" size="lg" @close="emit('close')">
    <template #header>
      <h2 class="truncate text-lg font-semibold text-gray-900 dark:text-white">Gastos de {{ monthLabel }}</h2>
    </template>
    <template #subheader>
      <div class="flex flex-col gap-3 border-b border-gray-200 pb-4 dark:border-white/[0.07]">
        <p class="flex flex-wrap items-baseline gap-x-2.5">
          <span class="text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{{ format(sum(rows)) }}</span>
          <span class="text-sm text-gray-500 dark:text-gray-400">em {{ rows.length }} {{ rows.length === 1 ? 'categoria' : 'categorias' }}</span>
        </p>
        <input
          v-model="query"
          type="search"
          aria-label="Buscar categoria"
          placeholder="Buscar categoria..."
          class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder:text-gray-400 sm:text-sm"
        />
      </div>
    </template>

    <section
      v-for="group in groups"
      :key="group.key"
      :ref="(el) => { if (group.key === 'rest') restRef = el as HTMLElement | null }"
      :aria-label="group.label"
    >
      <div v-if="group.label" class="flex justify-between gap-3 pb-1 pt-4 text-[13px] font-semibold text-gray-500 dark:text-gray-400">
        <h3>{{ group.label }}</h3>
        <span class="tabular-nums">{{ format(sum(group.rows)) }}</span>
      </div>
      <div v-for="row in group.rows" :key="row.id">
        <button
          type="button"
          class="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]"
          :aria-expanded="openIds.includes(row.id)"
          :aria-controls="`gastos-${row.id}`"
          @click="toggle(row.id)"
        >
          <span class="flex min-w-0 flex-1 flex-col gap-1.5">
            <span class="flex min-w-0 items-center gap-2">
              <span class="truncate text-[15px] font-medium text-gray-900 dark:text-white">{{ row.name }}</span>
              <span v-if="row.overBudgetPct" class="shrink-0 rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-600 dark:bg-red-500/[0.12] dark:text-red-400">
                +{{ row.overBudgetPct }}% do orçado
              </span>
            </span>
            <span class="block h-[5px] overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.07]" aria-hidden="true">
              <span class="block h-full rounded-full" :style="{ width: `${row.barPct}%`, background: row.color }"></span>
            </span>
          </span>
          <span class="flex w-24 shrink-0 flex-col items-end">
            <span class="text-[15px] font-semibold tabular-nums text-gray-900 dark:text-white">{{ format(row.value) }}</span>
            <span class="text-xs text-gray-500 dark:text-gray-400">{{ row.shareLabel }}</span>
          </span>
          <svg class="size-4 shrink-0 text-gray-500 transition-transform motion-reduce:transition-none dark:text-gray-400" :class="{ 'rotate-90': openIds.includes(row.id) }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
        </button>
        <ul v-if="openIds.includes(row.id)" :id="`gastos-${row.id}`" class="mb-2 rounded-lg bg-gray-50 px-3 py-1 dark:bg-white/[0.03]">
          <li v-for="item in row.items" :key="item.key" class="flex items-center gap-3 py-2 text-sm">
            <span class="w-11 shrink-0 tabular-nums text-gray-500 dark:text-gray-400">{{ dayMonth(item.day) }}</span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-gray-800 dark:text-gray-100">{{ item.name }}</span>
              <span v-if="item.source" class="block truncate text-xs text-gray-500 dark:text-gray-400">{{ item.source }}</span>
            </span>
            <span class="shrink-0 tabular-nums text-gray-900 dark:text-white">{{ format(item.value) }}</span>
          </li>
        </ul>
      </div>
    </section>
    <p v-if="!groups.length" class="py-8 text-center text-sm text-gray-500 dark:text-gray-400">Nenhuma categoria com esse nome.</p>
  </BaseModal>
</template>

<script setup lang="ts">
// Todas as categorias de gasto do mês, abertas a partir do bloco do Início.
// Os lançamentos aparecem aqui mesmo: a tela Despesas não mostra compra no
// cartão, e a soma não bateria com a da categoria.
import { computed, nextTick, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import { restSliceLabel } from '@/utils/chartTheme';
import { dayMonth } from '@/utils/negativePeriods';
import { TOP_CATEGORIES, searchSpending, spendingRows, type SpendingCategory } from '@/utils/monthSpending';

const props = defineProps<{
  show: boolean;
  monthLabel: string;
  categories: SpendingCategory[];
  budgets: Record<string, number>;
  /** Categoria que já abre expandida; sem ela, a janela abre em "Demais". */
  focusId: string | null;
  format: (value: number) => string;
}>();
const emit = defineEmits<{ close: [] }>();

const query = ref('');
const openIds = ref<string[]>([]);
const restRef = ref<HTMLElement | null>(null);

const rows = computed(() => spendingRows(props.categories, props.budgets));
const sum = (list: { value: number }[]) => list.reduce((total, r) => total + r.value, 0);

const groups = computed(() => {
  if (query.value.trim()) return [{ key: 'found', label: '', rows: searchSpending(rows.value, query.value) }].filter((g) => g.rows.length);
  const rest = rows.value.slice(TOP_CATEGORIES);
  if (!rest.length) return [{ key: 'top', label: '', rows: rows.value }];
  return [
    { key: 'top', label: `${TOP_CATEGORIES} maiores`, rows: rows.value.slice(0, TOP_CATEGORIES) },
    { key: 'rest', label: restSliceLabel(rest.length), rows: rest },
  ];
});

const toggle = (id: string) => {
  openIds.value = openIds.value.includes(id) ? openIds.value.filter((i) => i !== id) : [...openIds.value, id];
};

watch(() => props.show, async (show) => {
  if (!show) return;
  query.value = '';
  openIds.value = props.focusId ? [props.focusId] : [];
  await nextTick();
  if (!props.focusId) restRef.value?.scrollIntoView({ block: 'start' });
});
</script>
