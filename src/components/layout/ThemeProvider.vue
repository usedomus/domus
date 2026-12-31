<template>
  <slot></slot>
</template>

<script setup lang="ts">
// Tema claro/escuro (useThemePreference): aplica no documento ao abrir e a
// cada troca. O index.html já aplicou a escolha guardada antes do Vue subir.
import { computed, provide, watch } from 'vue'
import { useRouter } from 'vue-router'
import { applyTheme, currentTheme, useThemePreference } from '@/composables/useThemePreference'
import { useAuth } from '@/composables/useAuth'

const { toggleTheme: toggle } = useThemePreference()
const { user } = useAuth()

const isDarkMode = computed(() => currentTheme.value === 'dark')
const toggleTheme = () => toggle(user.value?.id)

// Só depois da primeira rota: antes disso o tema claro piscaria no login.
useRouter().isReady().then(applyTheme, applyTheme)
watch(currentTheme, applyTheme)

provide('theme', {
  isDarkMode,
  toggleTheme,
})
</script>

<script lang="ts">
import { inject } from 'vue'

export function useTheme() {
  const theme = inject('theme')
  if (!theme) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return theme
}
</script>
