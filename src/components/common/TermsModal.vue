<template>
  <div class="fixed inset-0 z-[9999] flex items-stretch justify-center sm:items-center sm:overflow-y-auto">
    <div class="flex w-full items-stretch justify-center sm:min-h-dvh sm:items-center sm:px-4 sm:pt-4 sm:pb-20">
      <!-- Background overlay -->
      <div
        class="fixed inset-0 bg-black bg-opacity-50"
      ></div>

      <!-- Modal — full page abaixo de sm, cartão centralizado a partir dali -->
      <div
        class="relative z-[10000] w-full h-dvh rounded-none border-0 flex flex-col sm:inline-block sm:w-full sm:max-w-2xl sm:h-auto sm:my-8 sm:rounded-2xl p-4 sm:p-6 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl dark:bg-gray-800"
        style="padding-top: max(env(safe-area-inset-top, 0px), 1rem)"
      >
        <!-- Header -->
        <div class="flex items-center justify-between mb-4 shrink-0">
          <h3 class="text-lg font-medium text-gray-900 dark:text-white">
            {{ title }}
          </h3>
          <button
            @click="$emit('close')"
            class="flex items-center justify-center w-11 h-11 -m-2.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Content -->
        <div class="flex-1 min-h-0 sm:max-h-96 overflow-y-auto">
          <div class="text-sm text-gray-600 dark:text-gray-300 space-y-4">
            <p class="text-xs text-gray-400 dark:text-gray-500">Última atualização: {{ LEGAL_LAST_UPDATED }}</p>
            <section v-for="section in sections" :key="section.title">
              <h4 class="font-semibold text-gray-800 dark:text-gray-200 mt-4 mb-2">{{ section.title }}</h4>
              <p v-for="(paragraph, i) in section.paragraphs" :key="i" class="mb-2">{{ paragraph }}</p>
            </section>
            <p class="text-xs text-gray-400 dark:text-gray-500">
              Versão completa sempre disponível em
              <router-link :to="type === 'terms' ? '/terms' : '/privacy'" class="text-brand-500 hover:underline" @click="$emit('close')">
                {{ type === 'terms' ? 'my.usedomus.app/terms' : 'my.usedomus.app/privacy' }}
              </router-link>.
            </p>
          </div>
        </div>

        <!-- Footer -->
        <div
          class="flex justify-end mt-6 shrink-0"
          style="padding-bottom: env(safe-area-inset-bottom, 0px)"
        >
          <button
            @click="$emit('close')"
            class="inline-flex items-center gap-2 px-4 h-11 text-sm font-medium text-gray-950 bg-brand-500 rounded-lg hover:bg-brand-600 shadow-theme-xs justify-center"
          ><ActionIcon name="save" size="sm" />
            Entendi
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { computed, ref } from 'vue'
import { useOverlayHistory } from '@/composables/useOverlayHistory'
import { TERMS_SECTIONS, PRIVACY_SECTIONS, LEGAL_LAST_UPDATED } from '@/data/legalContent'

interface Props {
  type?: 'terms' | 'privacy'
}

const props = withDefaults(defineProps<Props>(), {
  type: 'terms'
})

const emit = defineEmits<{
  close: []
}>()

// Montado via v-if do pai: aberto enquanto existir.
useOverlayHistory(ref(true), () => emit('close'))

const title = computed(() => {
  return props.type === 'terms' ? 'Termos de Uso' : 'Política de Privacidade'
})

const sections = computed(() => (props.type === 'terms' ? TERMS_SECTIONS : PRIVACY_SECTIONS))
</script>
