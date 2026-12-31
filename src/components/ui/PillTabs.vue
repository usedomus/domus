<template>
  <div
    :class="[
      'flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl',
      fullWidth ? 'w-full' : wrap ? 'w-full flex-wrap gap-1 sm:w-fit sm:flex-nowrap' : 'w-fit',
    ]"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      @click="$emit('update:modelValue', option.value)"
      :class="[
        'px-2.5 py-1.5 text-xs whitespace-nowrap font-medium rounded-lg transition-all duration-200 sm:px-4 sm:py-2 sm:text-sm',
        fullWidth ? 'flex-1' : wrap ? 'flex-1 min-w-[30%] flex items-center justify-center sm:flex-initial sm:min-w-0 sm:shrink-0' : 'shrink-0',
        modelValue === option.value
          ? `bg-white dark:bg-gray-700 shadow-sm ${option.activeColor || 'text-brand-600 dark:text-brand-400'}`
          : 'text-gray-500 hover:text-gray-700 dark:text-gray-400',
      ]"
    >
      <VIcon v-if="option.icon" :name="option.icon" class="w-3.5 h-3.5 mr-1.5 inline-block align-[-2px]" />
      {{ option.label }}
      <span v-if="option.count !== undefined" class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 text-gray-700 dark:bg-gray-600 dark:text-gray-200 rounded-full">{{ option.count }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
interface PillOption {
  value: string;
  label: string;
  activeColor?: string;
  count?: number;
  icon?: string;
}

withDefaults(
  defineProps<{
    modelValue: string;
    options: PillOption[];
    fullWidth?: boolean;
    // Quebra os pills em várias linhas em vez de estourar largura/rolar —
    // pra listas de opções longas (ex. seletor de seção do /graphs) onde
    // scroll horizontal escondido não é óbvio pro usuário.
    wrap?: boolean;
  }>(),
  {
    fullWidth: false,
    wrap: false,
  }
);

defineEmits<{ "update:modelValue": [value: string] }>();
</script>
