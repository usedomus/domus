<template>
  <div
    class="group grid cursor-pointer grid-cols-[2.5rem_1fr_auto] items-center gap-3 border-b border-gray-100 px-1 py-3 transition-colors hover:bg-gray-50 dark:border-white/[0.04] dark:hover:bg-white/[0.03] sm:gap-3.5"
    @click="emit('click')"
  >
    <!-- Ícone na cor da categoria (fundo translúcido) -->
    <span
      class="flex h-10 w-10 items-center justify-center rounded-xl"
      :style="{ color: iconColor, backgroundColor: `${iconColor}24` }"
      aria-hidden="true"
    >
      <slot name="icon" />
    </span>

    <!-- Nome + detalhe -->
    <div class="min-w-0">
      <p
        class="truncate text-[15px] font-medium sm:text-sm"
        :class="muted ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-white'"
      >
        {{ name }}
      </p>
      <p class="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        <span class="truncate">{{ meta }}</span>
        <span
          v-for="tag in tags"
          :key="tag.id"
          class="hidden shrink-0 font-medium sm:inline"
          :style="{ color: tag.color ? `color-mix(in srgb, ${tag.color} var(--user-color-ink, 100%), black)` : undefined }"
        >#{{ tag.name }}</span>
      </p>
    </div>

    <!-- Valor + estado + menu -->
    <div class="flex items-center gap-1">
      <div class="flex flex-col items-end">
        <span class="whitespace-nowrap text-[15px] font-semibold tabular-nums sm:text-sm" :class="toneClass">{{ amountText }}</span>
        <span v-if="statusText" class="whitespace-nowrap text-[11px] font-semibold text-amber-600 dark:text-amber-400">{{ statusText }}</span>
        <span v-else-if="feesText" class="whitespace-nowrap text-[11px] text-gray-400">{{ feesText }}</span>
      </div>
      <div class="shrink-0" @click.stop>
        <DropdownMenu
          :menuItems="menuItems"
          buttonClass="flex h-9 w-7 items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          menuClass="absolute right-0 z-40 w-44 p-2 space-y-1 bg-white border border-gray-200 top-full mt-1 rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Linha de transação das listagens (Despesas, Receitas, Transferências e
// Extrato). O dia fica no cabeçalho do grupo; aqui só o que identifica a
// transação e o valor. Pendente: nome e valor esmaecidos + "pendente".
import { computed } from 'vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import type { AmountTone } from '@/utils/transactionDisplay';

const props = defineProps<{
  iconColor: string;
  name: string;
  meta: string;
  tags?: { id: string; name: string; color?: string | null }[];
  amountText: string;
  amountTone: AmountTone;
  statusText?: string | null;
  feesText?: string | null;
  menuItems: unknown[];
}>();

const emit = defineEmits<{ click: [] }>();

const muted = computed(() => props.amountTone === 'muted');

const toneClass = computed(() => ({
  out: 'text-red-500 dark:text-red-400',
  in: 'text-green-600 dark:text-green-400',
  transfer: 'text-blue-500 dark:text-blue-300',
  muted: 'text-gray-500 dark:text-gray-400',
}[props.amountTone]));
</script>
