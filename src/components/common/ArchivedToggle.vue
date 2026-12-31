<template>
  <!-- Botão do canto (slot "actions" do PageBreadcrumb) que alterna a lista
       entre os itens em aberto e os arquivados (encerrados ou quitados).
       No celular vira só o ícone (44px); o rótulo fica no aria-label. -->
  <button
    type="button"
    class="flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors max-sm:h-11 max-sm:w-11 sm:px-3.5"
    :class="active
      ? 'border-brand-500 bg-brand-500/10 text-brand-600 dark:text-brand-400'
      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-transparent dark:text-gray-300 dark:hover:bg-gray-800'"
    :aria-pressed="active"
    :aria-label="active ? 'Voltar para os itens em aberto' : `Ver arquivados (${count})`"
    @click="$emit('toggle')"
  >
    <svg class="size-4 shrink-0 max-sm:size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" />
    </svg>
    <span class="hidden whitespace-nowrap sm:inline">{{ active ? 'Em aberto' : 'Arquivados' }}</span>
    <span v-if="!active && count" class="hidden rounded-full bg-gray-100 px-1.5 text-xs tabular-nums text-gray-600 sm:inline dark:bg-gray-800 dark:text-gray-300">{{ count }}</span>
  </button>
</template>

<script setup lang="ts">
defineProps<{ active: boolean; count: number }>();
defineEmits<{ toggle: [] }>();
</script>
