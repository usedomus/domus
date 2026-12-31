<template>
  <div class="max-w-xs rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-950/60 p-4 sm:max-w-sm">
    <p class="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{{ title }}</p>
    <p v-if="subtitle" class="mt-0.5 text-xs text-gray-600">{{ subtitle }}</p>

    <div class="mt-3 flex flex-col gap-2.5">
      <div v-for="(item, i) in items" :key="i" class="flex flex-col gap-1">
        <div class="flex items-baseline justify-between gap-3">
          <span class="truncate text-sm text-gray-400">{{ item.label }}</span>
          <span class="shrink-0 text-sm font-semibold tabular-nums" :class="colorClasses[item.color || 'neutral']">{{ item.value }}</span>
        </div>
        <div v-if="item.percent != null" class="h-1 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
          <div class="h-full rounded-full" :class="barClasses[item.color || 'neutral']" :style="{ width: `${Math.min(Math.max(item.percent, 0), 100)}%` }"></div>
        </div>
      </div>
    </div>

    <p v-if="footer" class="mt-3.5 border-t border-gray-200 dark:border-gray-800 pt-3 text-xs text-gray-500">{{ footer }}</p>
  </div>
</template>

<script setup lang="ts">
interface CardItem {
  label: string;
  value: string;
  color?: 'positive' | 'negative' | 'neutral' | 'warning';
  percent?: number;
}

defineProps<{
  title: string;
  subtitle?: string | null;
  items: CardItem[];
  footer?: string | null;
}>();

const colorClasses: Record<string, string> = {
  positive: 'text-emerald-600 dark:text-emerald-400',
  negative: 'text-rose-400',
  warning: 'text-amber-600 dark:text-amber-400',
  neutral: 'text-gray-900 dark:text-gray-100',
};

const barClasses: Record<string, string> = {
  positive: 'bg-emerald-400',
  negative: 'bg-rose-400',
  warning: 'bg-amber-400',
  neutral: 'bg-gray-400',
};
</script>
