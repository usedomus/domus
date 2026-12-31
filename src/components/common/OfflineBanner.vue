<template>
  <Transition
    enter-active-class="transition-all duration-200 ease-out"
    enter-from-class="opacity-0 -translate-y-full"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition-all duration-200 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 -translate-y-full"
  >
    <div
      v-if="!isOnline"
      class="fixed inset-x-0 top-0 z-[999998] flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-center text-xs font-medium text-gray-950 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)]"
      role="status"
    >
      <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3L21 21M8.5 16.5C9.5 15.5 10.7 15 12 15C13.3 15 14.5 15.5 15.5 16.5M5.5 12.5C6.5 11.5 7.7 11 9 11M15 11C16.3 11 17.5 11.5 18.5 12.5M2 8.5C3.8 6.9 5.9 5.7 8 5M12 5C15.3 5 18.3 6.3 20.5 8.5M12 19.5V19.51" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      Sem conexão — mostrando dados salvos em cache. Algumas ações ficam indisponíveis até a rede voltar.
    </div>
  </Transition>
</template>

<script setup lang="ts">
// Aviso de estado offline (F6 da auditoria PWA/mobile) — o app shell continua
// carregando via Service Worker mesmo sem rede (navigateFallback), mas sem
// isso o usuário não teria nenhum sinal visual do porquê os dados pararam
// de atualizar.
import { useOnlineStatus } from '@/composables/useOnlineStatus'

const { isOnline } = useOnlineStatus()
</script>
