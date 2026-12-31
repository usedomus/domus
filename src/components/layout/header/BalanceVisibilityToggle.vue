<template>
  <button
    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white shadow-theme-xs text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900 dark:bg-white/[0.05] dark:shadow-none dark:text-gray-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
    :title="showBalances ? 'Ocultar saldos' : 'Exibir saldos'"
    :aria-label="showBalances ? 'Ocultar saldos' : 'Exibir saldos'"
    @click="handleToggle"
  >
    <VIcon :name="showBalances ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
  </button>
</template>

<script setup lang="ts">
import { useAuth } from '@/composables/useAuth'
import { useBalanceVisibility } from '@/composables/useBalanceVisibility'

const { user } = useAuth()
const { showBalances, toggleBalanceVisibility } = useBalanceVisibility()

const handleToggle = () => {
  if (!user.value) return
  void toggleBalanceVisibility(user.value.id)
}
</script>
