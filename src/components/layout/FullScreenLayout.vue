<template>
  <div class="min-h-dvh">
    <main>
      <slot></slot>
    </main>
  </div>
</template>

<script setup lang="ts">
import { useForcedDarkTheme } from '@/composables/useThemePreference'

// Moldura das telas de acesso: o fundo animado é sempre escuro.
useForcedDarkTheme()
</script>
