<template>
  <FullScreenLayout>
    <div ref="vantaRef" class="fixed inset-0 w-screen h-dvh"></div>
    <div class="relative flex flex-col justify-center w-full h-dvh overflow-y-auto p-6 z-1 sm:p-0 lg:flex-row">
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
                  Criar Conta
                </h1>
                <p class="text-sm text-gray-500 dark:text-gray-400">
                  Preencha os dados para criar sua conta no Domus
                </p>
              </div>
              <div>
                <!-- Cadastro fechado (app_settings.signups_enabled) -->
                <div v-if="!signupsOpen" class="mb-5 p-3 text-sm text-amber-700 bg-amber-50 rounded-md dark:bg-amber-500/10 dark:text-amber-300">
                  Novos cadastros estão fechados no momento. Se você recebeu um convite para um espaço, use o link do e-mail do convite.
                </div>

                <!-- Error Message -->
                <div v-if="error" class="mb-5 p-3 text-sm text-red-600 bg-red-50 rounded-md dark:bg-red-900/20 dark:text-red-400">
                  {{ error }}
                </div>

                <!-- Termos -->
                <div class="flex items-start mb-5">
                  <input
                    id="agreeToTerms"
                    v-model="agreeToTerms"
                    type="checkbox"
                    class="w-4 h-4 mt-1 text-primary-600 border-gray-300 rounded focus:ring-primary-500 dark:border-gray-700 dark:bg-gray-800"
                  />
                  <label for="agreeToTerms" class="ml-2 text-sm text-gray-600 dark:text-gray-400">
                    Eu concordo com os
                    <button type="button" @click="showTermsModal = true" class="text-brand-500 hover:text-brand-600 dark:text-brand-400">
                      Termos de Uso
                    </button>
                    e
                    <button type="button" @click="showPrivacyModal = true" class="text-brand-500 hover:text-brand-600 dark:text-brand-400">
                      Política de Privacidade
                    </button>
                  </label>
                </div>

                <!-- Cadastro com Google -->
                <div class="grid grid-cols-1 gap-3">
                  <button
                    type="button"
                    :disabled="!signupsOpen || !agreeToTerms || googleLoading"
                    @click="handleGoogleSignIn"
                    class="inline-flex items-center justify-center gap-3 py-3 text-sm font-normal text-gray-700 transition-colors bg-gray-100 rounded-lg px-7 hover:bg-gray-200 hover:text-gray-800 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-white/5 dark:text-white/90 dark:hover:bg-white/10"
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 20 20"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M18.7511 10.1944C18.7511 9.47495 18.6915 8.94995 18.5626 8.40552H10.1797V11.6527H15.1003C15.0011 12.4597 14.4654 13.675 13.2749 14.4916L13.2582 14.6003L15.9087 16.6126L16.0924 16.6305C17.7788 15.1041 18.7511 12.8583 18.7511 10.1944Z"
                        fill="#4285F4"
                      />
                      <path
                        d="M10.1788 18.75C12.5895 18.75 14.6133 17.9722 16.0915 16.6305L13.274 14.4916C12.5201 15.0068 11.5081 15.3666 10.1788 15.3666C7.81773 15.3666 5.81379 13.8402 5.09944 11.7305L4.99473 11.7392L2.23868 13.8295L2.20264 13.9277C3.67087 16.786 6.68674 18.75 10.1788 18.75Z"
                        fill="#34A853"
                      />
                      <path
                        d="M5.10014 11.7305C4.91165 11.186 4.80257 10.6027 4.80257 9.99992C4.80257 9.3971 4.91165 8.81379 5.09022 8.26935L5.08523 8.1534L2.29464 6.02954L2.20333 6.0721C1.5982 7.25823 1.25098 8.5902 1.25098 9.99992C1.25098 11.4096 1.5982 12.7415 2.20333 13.9277L5.10014 11.7305Z"
                        fill="#FBBC05"
                      />
                      <path
                        d="M10.1789 4.63331C11.8554 4.63331 12.9864 5.34303 13.6312 5.93612L16.1511 3.525C14.6035 2.11528 12.5895 1.25 10.1789 1.25C6.68676 1.25 3.67088 3.21387 2.20264 6.07218L5.08953 8.26943C5.81381 6.15972 7.81776 4.63331 10.1789 4.63331Z"
                        fill="#EB4335"
                      />
                    </svg>
                    {{ googleLoading ? 'Redirecionando...' : 'Cadastrar com Google' }}
                  </button>
                </div>
                <div class="flex items-center gap-3 py-3 sm:py-5">
                  <div class="flex-1 border-t border-white/20 dark:border-white/10"></div>
                  <span class="text-sm text-gray-500 dark:text-gray-400">Ou</span>
                  <div class="flex-1 border-t border-white/20 dark:border-white/10"></div>
                </div>

                <form @submit.prevent="handleSubmit">
                  <div class="space-y-5">
                    <!-- Nome -->
                    <div>
                      <label for="firstName" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                        Nome<span class="text-error-500">*</span>
                      </label>
                      <input
                        id="firstName"
                        v-model="firstName"
                        type="text"
                        required
                        class="w-full px-4 py-3 text-sm text-gray-700 transition-colors bg-white border border-gray-300 rounded-lg outline-none dark:bg-gray-800 dark:border-gray-700 dark:text-white/90 focus:border-primary-500 dark:focus:border-primary-500"
                        placeholder="Digite seu nome"
                      />
                    </div>

                    <!-- Sobrenome -->
                    <div>
                      <label for="lastName" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                        Sobrenome<span class="text-error-500">*</span>
                      </label>
                      <input
                        id="lastName"
                        v-model="lastName"
                        type="text"
                        required
                        class="w-full px-4 py-3 text-sm text-gray-700 transition-colors bg-white border border-gray-300 rounded-lg outline-none dark:bg-gray-800 dark:border-gray-700 dark:text-white/90 focus:border-primary-500 dark:focus:border-primary-500"
                        placeholder="Digite seu sobrenome"
                      />
                    </div>

                    <!-- Nome da Família -->
                    <div>
                      <label for="familyName" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                        Nome da Família<span class="text-error-500">*</span>
                      </label>
                      <input
                        id="familyName"
                        v-model="familyName"
                        type="text"
                        required
                        class="w-full px-4 py-3 text-sm text-gray-700 transition-colors bg-white border border-gray-300 rounded-lg outline-none dark:bg-gray-800 dark:border-gray-700 dark:text-white/90 focus:border-primary-500 dark:focus:border-primary-500"
                        placeholder="Ex: Família Silva"
                      />
                    </div>

                    <!-- Email -->
                    <div>
                      <label for="email" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                        Email<span class="text-error-500">*</span>
                      </label>
                      <input
                        id="email"
                        v-model="email"
                        type="email"
                        autocomplete="email"
                        inputmode="email"
                        required
                        class="w-full px-4 py-3 text-sm text-gray-700 transition-colors bg-white border border-gray-300 rounded-lg outline-none dark:bg-gray-800 dark:border-gray-700 dark:text-white/90 focus:border-primary-500 dark:focus:border-primary-500"
                        placeholder="Digite seu email"
                      />
                    </div>

                    <!-- Senha -->
                    <div>
                      <label for="password" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                        Senha<span class="text-error-500">*</span>
                      </label>
                      <div class="relative">
                        <input
                          id="password"
                          v-model="password"
                          :type="showPassword ? 'text' : 'password'"
                          autocomplete="new-password"
                          required
                          class="w-full px-4 py-3 text-sm text-gray-700 transition-colors bg-white border border-gray-300 rounded-lg outline-none dark:bg-gray-800 dark:border-gray-700 dark:text-white/90 focus:border-primary-500 dark:focus:border-primary-500"
                          placeholder="Digite sua senha"
                        />
                        <button
                          type="button"
                          @click="togglePasswordVisibility"
                          aria-label="Mostrar ou ocultar senha"
                          class="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                        >
                          <svg v-if="!showPassword" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                          <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    <!-- Botão Submit -->
                    <button
                      type="submit"
                      :disabled="loading || !signupsOpen"
                      class="w-full py-3 text-sm font-medium text-gray-950 transition-colors rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed shadow-theme-xs"
                    >
                      {{ loading ? 'Criando conta...' : 'Criar Conta' }}
                    </button>

                    <!-- Link para Login -->
                    <p class="text-sm text-center text-gray-600 dark:text-gray-400">
                      Já tem uma conta?
                      <router-link to="/signin" class="font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400">
                        Entrar
                      </router-link>
                    </p>
                  </div>
                </form>
              </div>
            </div>
          </div>
          </div>
        </div>

        <!-- Vanta Background -->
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

    <!-- Modals -->
    <TermsModal v-if="showTermsModal" type="terms" @close="showTermsModal = false" />
    <TermsModal v-if="showPrivacyModal" type="privacy" @close="showPrivacyModal = false" />
  </FullScreenLayout>
</template>

<script setup lang="ts">
import FullScreenLayout from '@/components/layout/FullScreenLayout.vue'
import TermsModal from '@/components/common/TermsModal.vue'
import { ref, onMounted } from 'vue'
import { fetchSignupsOpen } from '@/utils/signupGate'
import { RouterLink, useRouter } from 'vue-router'
import { useVanta } from '@/composables/useVanta'
import { useAuth } from '@/composables/useAuth'
import { useSupabaseErrors } from '@/composables/useSupabaseErrors'

const router = useRouter()
const { signUp, signInWithGoogle } = useAuth()
const { translateError } = useSupabaseErrors()

const firstName = ref('')
const lastName = ref('')
const familyName = ref('')
const email = ref('')
const password = ref('')
const showPassword = ref(false)
const agreeToTerms = ref(false)
const vantaRef = ref(null)
const loading = ref(false)
const googleLoading = ref(false)
const error = ref('')
const signupsOpen = ref(true)
onMounted(async () => { signupsOpen.value = await fetchSignupsOpen() })
const success = ref('')
const showTermsModal = ref(false)
const showPrivacyModal = ref(false)

useVanta(vantaRef)

const togglePasswordVisibility = () => {
  showPassword.value = !showPassword.value
}

const handleGoogleSignIn = async () => {
  if (!agreeToTerms.value) {
    error.value = 'Você deve concordar com os termos e condições'
    return
  }
  try {
    googleLoading.value = true
    error.value = ''
    await signInWithGoogle()
  } catch (err: any) {
    error.value = translateError(err)
    googleLoading.value = false
  }
}

const handleSubmit = async () => {
  if (!agreeToTerms.value) {
    error.value = 'Você deve concordar com os termos e condições'
    return
  }

  try {
    loading.value = true
    error.value = ''
    success.value = ''

    const fullName = `${firstName.value} ${lastName.value}`.trim()
    
    await signUp({
      email: email.value,
      password: password.value,
      fullName,
      familyName: familyName.value
    })

    // Reset form
    firstName.value = ''
    lastName.value = ''
    familyName.value = ''
    email.value = ''
    password.value = ''
    agreeToTerms.value = false
    
    // Redirect to login with success message
    void router.push('/signin?success=account-created')
    
  } catch (err: any) {
    error.value = translateError(err)
  } finally {
    loading.value = false
  }
}
</script>
