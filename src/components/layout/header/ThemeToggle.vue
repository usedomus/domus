<template>
  <!-- Fica ao lado do "ocultar saldos". No app Android não aparece (lá o tema
       é sempre escuro nesta primeira versão). -->
  <button
    v-if="!isEmbedded"
    type="button"
    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white shadow-theme-xs text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900 dark:bg-white/[0.05] dark:shadow-none dark:text-gray-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
    :title="isDark ? 'Usar tema claro' : 'Usar tema escuro'"
    :aria-label="isDark ? 'Usar tema claro' : 'Usar tema escuro'"
    @click="toggleTheme(user?.id)"
  >
    <!-- No escuro mostra o sol (vai para o claro); no claro, a lua. -->
    <svg v-if="isDark" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
    <svg v-else class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useAuth } from '@/composables/useAuth'
import { useThemePreference } from '@/composables/useThemePreference'

const { user } = useAuth()
const { theme, isEmbedded, toggleTheme } = useThemePreference()
const isDark = computed(() => theme.value === 'dark')
</script>
