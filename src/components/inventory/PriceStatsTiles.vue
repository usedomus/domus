<template>
  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
    <div class="rounded-lg p-2.5" :class="stats.current_price != null ? 'bg-brand-500/[0.12]' : 'bg-gray-100 dark:bg-gray-800'">
      <p class="text-[11px]" :class="stats.current_price != null ? 'text-brand-600 dark:text-brand-400' : 'text-gray-500 dark:text-gray-400'">Atual</p>
      <template v-if="stats.current_price != null">
        <p class="text-lg font-bold text-gray-900 dark:text-white leading-tight">{{ formatBRL(stats.current_price) }}</p>
        <p class="text-[11px] text-gray-500 dark:text-gray-400">{{ formatShortDateBR(stats.current_price_date) }}</p>
      </template>
      <p v-else class="text-xs text-gray-500 dark:text-gray-400 leading-tight mt-1">Sem compra em 90 dias</p>
    </div>
    <div class="rounded-lg p-2.5 bg-gray-100 dark:bg-gray-800">
      <p class="text-[11px] text-gray-500 dark:text-gray-400">Mediana</p>
      <p class="text-lg font-bold text-gray-900 dark:text-white leading-tight">{{ formatBRL(stats.median_price) }}</p>
    </div>
    <div class="rounded-lg p-2.5 bg-gray-100 dark:bg-gray-800">
      <p class="text-[11px] text-gray-500 dark:text-gray-400">Menor</p>
      <p class="text-lg font-bold text-emerald-500 dark:text-emerald-400 leading-tight">{{ formatBRL(stats.min_price) }}</p>
      <p class="text-[11px] text-gray-500 dark:text-gray-400">{{ formatShortDateBR(stats.min_price_date) }}</p>
    </div>
    <div class="rounded-lg p-2.5 bg-gray-100 dark:bg-gray-800">
      <p class="text-[11px] text-gray-500 dark:text-gray-400">Maior</p>
      <p class="text-lg font-bold text-rose-500 dark:text-rose-400 leading-tight">{{ formatBRL(stats.max_price) }}</p>
      <p class="text-[11px] text-gray-500 dark:text-gray-400">{{ formatShortDateBR(stats.max_price_date) }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatBRL } from '@/utils/currency';
import { formatShortDateBR, type PriceStats } from '@/components/inventory/priceStats';

defineProps<{ stats: PriceStats }>();
</script>
