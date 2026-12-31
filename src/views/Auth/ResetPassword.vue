<template>
  <FullScreenLayout>
    <div ref="vantaRef" class="fixed inset-0 w-screen h-dvh"></div>
    <div class="relative p-6 z-1 sm:p-0">
      <div class="relative flex flex-col justify-center w-full h-dvh lg:flex-row">
        <div class="relative flex flex-col flex-1 w-full lg:w-1/2">
          <div class="relative z-10 flex flex-col w-full max-w-md p-6 mx-auto my-auto rounded-2xl border border-white/10 bg-white/10 backdrop-blur-md dark:bg-white/5 sm:p-8">
          <div class="w-full mx-auto mb-4">
            <router-link
              to="/signin"
              class="inline-flex items-center text-sm text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
            >
              <svg class="stroke-current" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M12.7083 5L7.5 10.2083L12.7083 15.4167" stroke="" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              Voltar ao login
            </router-link>
          </div>
          <div class="flex flex-col justify-center flex-1 w-full mx-auto">
            <div>
              <div class="mb-5 sm:mb-8">
                <h1 class="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
                  Recuperar Senha
                </h1>
                <p class="text-sm text-gray-500 dark:text-gray-400">
                  Digite seu email para receber o link de recuperação
                </p>
              </div>
              <div>
                <form @submit.prevent="handleSubmit">
                  <div class="space-y-5">
                    <!-- Success Message -->
                    <div v-if="successMessage" class="p-3 text-sm text-green-600 bg-green-50 rounded-md dark:bg-green-900/20 dark:text-green-400">
                      {{ successMessage }}
                    </div>
                    <!-- Error Message -->
                    <div v-if="errorMessage" class="p-3 text-sm text-red-600 bg-red-50 rounded-md dark:bg-red-900/20 dark:text-red-400">
                      {{ errorMessage }}
                    </div>
                    <!-- Email -->
                    <div>
                      <label for="email" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                        Email<span class="text-error-500">*</span>
                      </label>
                      <input
                        v-model="email"
                        type="email"
                        id="email"
                        autocomplete="email"
                        inputmode="email"
                        required
                        placeholder="info@gmail.com"
                        class="dark:bg-dark-900 h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                      />
                    </div>
                    <!-- Button -->
                    <div>
                      <button
                        type="submit"
                        :disabled="loading"
                        class="flex items-center justify-center w-full px-4 py-3 text-sm font-medium text-gray-950 transition rounded-lg bg-brand-500 shadow-theme-xs hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {{ loading ? 'Enviando...' : 'Enviar Link de Recuperação' }}
                      </button>
                    </div>
                  </div>
                </form>
                <div class="mt-5">
                  <p class="text-sm font-normal text-center text-gray-700 dark:text-gray-400 sm:text-start">
                    Lembrou a senha?
                    <router-link to="/signin" class="text-brand-500 hover:text-brand-600 dark:text-brand-400">
                      Entrar
                    </router-link>
                  </p>
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
        <div
          class="relative items-center hidden w-full h-full lg:w-1/2 lg:grid"
        >
          <div class="flex items-center justify-center z-1">
            <div class="flex flex-col items-center max-w-xs bg-white/10 backdrop-blur-md rounded-2xl p-6 border border-white/20">
              <router-link to="/" class="block mb-4">
                <img width="{231}" height="{48}" src="/images/logo/auth-logo.svg" alt="Logo" />
              </router-link>
              <p class="text-center text-gray-400 dark:text-white/60">
                Domus - Ecossistema de gestão pessoal focado no ambiente familiar
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </FullScreenLayout>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import FullScreenLayout from '@/components/layout/FullScreenLayout.vue'
import { useVanta } from '@/composables/useVanta'
import { useSupabaseErrors } from '@/composables/useSupabaseErrors'
import { supabase } from '@/lib/supabase'

const email = ref('')
const vantaRef = ref(null)
const successMessage = ref('')
const errorMessage = ref('')
const loading = ref(false)
const { translateError } = useSupabaseErrors()

useVanta(vantaRef)

const handleSubmit = async () => {
  try {
    loading.value = true
    errorMessage.value = ''
    successMessage.value = ''
    
    const { error } = await supabase.auth.resetPasswordForEmail(email.value, {
      redirectTo: `${window.location.origin}/update-password`,
    })
    
    if (error) throw error
    
    successMessage.value = 'Link de recuperação enviado! Verifique seu email.'
    email.value = ''
  } catch (error: any) {
    errorMessage.value = translateError(error)
  } finally {
    loading.value = false
  }
}
</script>
