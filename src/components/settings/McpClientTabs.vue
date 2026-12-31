<template>
  <div class="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1 dark:bg-white/[0.04]" role="tablist" aria-label="Cliente MCP">
    <button
      v-for="c in clients"
      :key="c.value"
      type="button"
      role="tab"
      :aria-selected="modelValue === c.value"
      class="h-11 shrink-0 sm:h-9 rounded-lg px-3.5 text-sm font-medium transition-colors"
      :class="modelValue === c.value ? 'bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
      @click="emit('update:modelValue', c.value)"
    >{{ c.label }}</button>
  </div>
</template>

<script setup lang="ts" generic="T extends string">
// Abas Claude Code / Claude Desktop / n8n e outros (Configurações › Integrações).
defineProps<{ modelValue: T; clients: { value: T; label: string }[] }>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
</script>
