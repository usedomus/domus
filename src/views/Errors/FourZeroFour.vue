<template>
  <div
    class="relative flex flex-col items-center justify-center min-h-dvh p-6 overflow-hidden z-1 bg-gradient-to-br from-brand-50 to-brand-100 dark:from-gray-900 dark:to-gray-800"
  >
    <common-grid-shape />
    <!-- Centered Content -->
    <div class="mx-auto w-full max-w-[242px] text-center sm:max-w-[472px]">
      <!-- Logo -->
      <div class="mb-8">
        <router-link to="/" class="inline-block">
          <img src="/images/logo/logo.svg" alt="Domus" class="h-12 mx-auto" />
        </router-link>
      </div>

      <h1
        class="mb-8 font-bold text-brand-600 text-8xl dark:text-brand-400 xl:text-9xl"
      >
        404
      </h1>

      <div class="mb-8">
        <h2 class="text-2xl font-semibold text-gray-800 dark:text-white mb-2">
          Página não encontrada
        </h2>
      </div>

      <p
        class="mt-6 mb-8 text-base text-gray-600 dark:text-gray-300 sm:text-lg"
      >
        A página que você está procurando não existe ou foi movida.
      </p>

      <router-link
        to="/"
        class="inline-flex items-center justify-center rounded-lg bg-brand-500 px-6 py-3.5 text-sm font-medium text-gray-950 shadow-theme-xs hover:bg-brand-600 transition-colors"
      >
        Voltar ao Início
      </router-link>
    </div>
    <!-- Footer -->
    <p
      class="absolute text-sm text-center text-gray-500 -translate-x-1/2 bottom-6 left-1/2 dark:text-gray-400"
    >
      &copy; {{ currentYear }} - Domus - O seu lar, organizado
    </p>
  </div>
</template>

<script setup>
import { ref } from "vue";
import CommonGridShape from "../../components/common/CommonGridShape.vue";

const currentYear = ref(new Date().getFullYear());
</script>
