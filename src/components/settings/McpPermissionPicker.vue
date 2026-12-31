<template>
  <fieldset class="min-w-0 space-y-2">
    <legend class="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">{{ legend }}</legend>
    <label
      v-for="o in options"
      :key="String(o.value)"
      class="flex cursor-pointer gap-3 rounded-xl border px-4 py-3.5"
      :class="modelValue === o.value ? 'border-brand-500 bg-brand-500/10' : 'border-gray-300 dark:border-gray-700'"
    >
      <input
        type="radio"
        :name="name"
        :checked="modelValue === o.value"
        class="mt-0.5 size-4.5 shrink-0 accent-brand-500"
        @change="emit('update:modelValue', o.value)"
      />
      <span class="min-w-0">
        <span class="block text-sm font-semibold text-gray-800 dark:text-white/90">{{ o.label }}</span>
        <span class="block text-sm text-gray-600 dark:text-gray-400">{{ o.desc }}</span>
      </span>
    </label>
  </fieldset>
</template>

<script setup lang="ts">
// Permissão de um acesso ao MCP: só leitura (false) ou leitura e escrita (true).
// Usado no token novo (McpConfig) e no consentimento OAuth.
import { computed, useId } from 'vue';

const props = defineProps<{ modelValue: boolean; legend: string; readDesc: string; writeDesc: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

const name = useId();
const options = computed(() => [
  { value: false, label: 'Só leitura', desc: props.readDesc },
  { value: true, label: 'Leitura e escrita', desc: props.writeDesc },
]);
</script>
