<template>
  <Transition
    enter-active-class="transition-all duration-300 ease-out"
    enter-from-class="opacity-0 translate-y-4"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition-all duration-200 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 translate-y-4"
  >
    <div
      v-if="needRefresh || offlineReady"
      class="fixed inset-x-0 bottom-0 z-[999999] flex justify-center px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]"
    >
      <div
        class="flex w-full max-w-md items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-theme-lg dark:border-gray-700 dark:bg-gray-800"
      >
        <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
          <VIcon name="fa-cloud-download-alt" class="h-5 w-5" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-gray-800 dark:text-white/90">
            {{ needRefresh ? 'Nova versão disponível' : 'Domus pronto para uso offline' }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {{ needRefresh ? 'Atualize para pegar as últimas mudanças.' : 'Assets essenciais já estão em cache neste dispositivo.' }}
          </p>
        </div>
        <button
          v-if="needRefresh"
          type="button"
          class="flex h-11 shrink-0 items-center justify-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-gray-950 hover:bg-brand-600 gap-1.5"
          @click="updateServiceWorker()"
        ><ActionIcon name="sync" size="sm" />
          Atualizar
        </button>
        <button
          type="button"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5"
          aria-label="Fechar"
          @click="close"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 4L4 12M4 4L12 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Prompt de atualização de Service Worker (skipWaiting/reload) — cobre o
// achado F6 da auditoria PWA/mobile: sem isso, um deploy novo nunca chega
// pra quem já tem a app aberta/instalada até um refresh manual "duro".
import { useRegisterSW } from 'virtual:pwa-register/vue'

const {
  needRefresh,
  offlineReady,
  updateServiceWorker,
} = useRegisterSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    // Checa por atualização a cada 60min de app aberta e sempre que o app
    // volta pra tela (PWA instalada fica dias em segundo plano sem recarregar)
    // — no máximo 1 checagem a cada 5min.
    if (!registration) return
    let lastCheck = Date.now()
    const check = () => {
      if (Date.now() - lastCheck < 5 * 60 * 1000) return
      lastCheck = Date.now()
      registration.update().catch((err) => console.warn('Falha ao checar atualização do app:', err))
    }
    setInterval(check, 60 * 60 * 1000)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check()
    })
  },
})

const close = () => {
  needRefresh.value = false
  offlineReady.value = false
}
</script>
