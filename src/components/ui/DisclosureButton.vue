<template>
  <!-- Linha que abre/fecha uma lista recolhida (itens de uma dívida, parcelas). -->
  <button
    type="button"
    class="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
    :aria-expanded="open"
    :aria-controls="controls"
    @click="$emit('toggle')"
  >
    <svg class="size-4 shrink-0 transition-transform" :class="{ 'rotate-90': open }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
    <span>{{ label }}</span>
  </button>
</template>

<script setup lang="ts">
defineProps<{ open: boolean; label: string; controls?: string }>();
defineEmits<{ toggle: [] }>();
</script>
