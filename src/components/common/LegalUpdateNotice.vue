<template>
  <section
    v-if="visible"
    aria-label="Atualização dos termos"
    class="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:flex-row sm:items-center"
  >
    <p class="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-300">
      Atualizamos os
      <router-link to="/terms" class="font-medium text-brand-600 underline dark:text-brand-400">Termos de Uso</router-link>
      e a
      <router-link to="/privacy" class="font-medium text-brand-600 underline dark:text-brand-400">Política de Privacidade</router-link>
      em {{ LEGAL_LAST_UPDATED }}, com mais detalhes sobre Google Agenda, IA e integrações.
    </p>
    <button
      type="button"
      class="h-11 shrink-0 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
      @click="dismissForToday(KEY)"
    >
      Entendi
    </button>
  </section>
</template>

<script setup lang="ts">
// Mudança nos termos ou na política: aparece no Início até a pessoa dispensar
// (uma vez por versão, em todos os dispositivos). Quem criou a conta depois da
// mudança já aceitou o texto novo. A leitura das dispensas é do CashflowAlert.
import { computed } from 'vue';
import { useAuth } from '@/composables/useAuth';
import { useDismissedAlerts } from '@/composables/useDismissedAlerts';
import { LEGAL_LAST_UPDATED, LEGAL_VERSION } from '@/data/legalContent';

const KEY = `legal:${LEGAL_VERSION}`;
const { user } = useAuth();
const { ready, isDismissed, dismissForToday } = useDismissedAlerts();
const visible = computed(() => ready.value && !!user.value && user.value.created_at < LEGAL_VERSION && !isDismissed(KEY));
</script>
