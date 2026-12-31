<template>
  <FullScreenLayout>
    <div ref="vantaRef" class="fixed inset-0 w-screen h-dvh"></div>
    <div class="relative p-6 z-1 sm:p-0">
      <div
        class="relative flex flex-col justify-center w-full h-dvh lg:flex-row"
      >
        <div class="relative flex flex-col flex-1 w-full lg:w-1/2">
          <div class="relative z-10 flex flex-col justify-center flex-1 w-full max-w-md p-6 mx-auto my-auto rounded-2xl border border-white/10 bg-white/10 backdrop-blur-md dark:bg-white/5 sm:p-8">
            <div>
              <div class="mb-5 sm:mb-8">
                <h1
                  class="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md"
                >
                  Aceitar Convite
                </h1>
                <p class="text-sm text-gray-500 dark:text-gray-400">
                  Complete seu cadastro para aceitar o convite!
                </p>
                <div v-if="workspaceName" class="mt-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                  <p class="text-sm text-blue-700 dark:text-blue-300">
                    <strong>Espaço:</strong> {{ workspaceName }}
                  </p>
                  <p class="text-sm text-blue-600 dark:text-blue-400">
                    <strong>Função:</strong> {{ translateRole(inviteRole) }}
                  </p>
                </div>
              </div>
              
              <div v-if="successMessage" class="mb-4 p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <p class="text-sm text-green-700 dark:text-green-300">{{ successMessage }}</p>
              </div>
              
              <div v-if="errorMessage" class="mb-4 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
                <p class="text-sm text-red-700 dark:text-red-300">{{ errorMessage }}</p>
              </div>

              <form @submit.prevent="completeInvite" class="space-y-4">
                <div>
                  <label for="invite-email" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                    Email
                  </label>
                  <input id="invite-email"
                    :value="inviteEmail"
                    disabled
                    class="h-11 w-full rounded-lg border border-gray-300 bg-gray-50 py-2.5 pl-4 pr-4 text-sm text-gray-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-400"
                  />
                </div>

                <div>
                  <label for="invite-nome-completo" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                    Nome Completo<span class="text-error-500">*</span>
                  </label>
                  <input id="invite-nome-completo"
                    v-model="fullName"
                    type="text"
                    required
                    placeholder="Digite seu nome completo"
                    class="h-11 w-full rounded-lg border border-gray-300 bg-transparent py-2.5 pl-4 pr-4 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                  />
                </div>

                <div>
                  <label for="invite-senha" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                    Senha<span class="text-error-500">*</span>
                  </label>
                  <div class="relative">
                    <input id="invite-senha"
                      v-model="password"
                      :type="showPassword ? 'text' : 'password'"
                      autocomplete="new-password"
                      required
                      placeholder="Digite sua senha"
                      class="h-11 w-full rounded-lg border border-gray-300 bg-transparent py-2.5 pl-4 pr-11 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                    />
                    <button
                      type="button"
                      @click="showPassword = !showPassword"
                      :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                      class="absolute z-30 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-gray-500 cursor-pointer right-0 top-1/2 dark:text-gray-400"
                    >
                      <svg v-if="!showPassword" class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                        <path fill-rule="evenodd" d="M10 12a2 2 0 100-4 2 2 0 000 4z" clip-rule="evenodd" />
                        <path fill-rule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clip-rule="evenodd" />
                      </svg>
                      <svg v-else class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                        <path fill-rule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074l-1.78-1.781zm4.261 4.26l1.514 1.515a2.003 2.003 0 012.45 2.45l1.514 1.514a4 4 0 00-5.478-5.478z" clip-rule="evenodd" />
                        <path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.741L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.065 7 9.542 7 .847 0 1.669-.105 2.454-.303z" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div>
                  <label for="invite-confirmar-senha" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                    Confirmar Senha<span class="text-error-500">*</span>
                  </label>
                  <input id="invite-confirmar-senha"
                    v-model="confirmPassword"
                    type="password"
                    autocomplete="new-password"
                    required
                    placeholder="Confirme sua senha"
                    class="h-11 w-full rounded-lg border border-gray-300 bg-transparent py-2.5 pl-4 pr-4 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                  />
                </div>

                <button
                  type="submit"
                  :disabled="loading"
                  class="w-full h-11 bg-brand-500 hover:bg-brand-600 text-gray-950 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <VIcon v-if="!loading" name="fa-user-check" class="w-4 h-4" />
                  <div v-if="loading" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  {{ loading ? 'Processando...' : 'Aceitar Convite' }}
                </button>
              </form>
            </div>
          </div>
        </div>
        
        <div
          class="relative flex-1 hidden w-full lg:flex lg:w-1/2"
        ></div>
      </div>
    </div>
  </FullScreenLayout>
</template>
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FullScreenLayout from '@/components/layout/FullScreenLayout.vue'
import { useVanta } from '@/composables/useVanta'
import { useSupabaseErrors } from '@/composables/useSupabaseErrors'
import { supabase } from '@/lib/supabase'

const route = useRoute()
const router = useRouter()
const { translateError } = useSupabaseErrors()

const fullName = ref('')
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const vantaRef = ref(null)
const successMessage = ref('')
const errorMessage = ref('')
const loading = ref(false)

// Dados do convite
const inviteEmail = ref('')
const inviteWorkspaceId = ref('')
const inviteRole = ref('')
const workspaceName = ref('')

const translateRole = (role: string) => {
  const translations: Record<string, string> = {
    'owner': 'Proprietário',
    'admin': 'Administrador',
    'member': 'Membro',
    'viewer': 'Visualizador'
  }
  return translations[role] || role
}

useVanta(vantaRef)

const completeInvite = async () => {
  if (password.value !== confirmPassword.value) {
    errorMessage.value = 'As senhas não coincidem'
    return
  }

  if (password.value.length < 6) {
    errorMessage.value = 'A senha deve ter pelo menos 6 caracteres'
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    // Atualizar dados do usuário no auth
    const { error: updateError } = await supabase.auth.updateUser({
      password: password.value,
      data: {
        full_name: fullName.value
      }
    })

    if (updateError) throw updateError

    // Atualizar também na tabela profiles
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ full_name: fullName.value })
        .eq('id', user.id)

      if (profileError) {
        console.error('Erro ao atualizar profile:', profileError)
      }
    }

    successMessage.value = 'Convite aceito com sucesso! Redirecionando...'
    
    setTimeout(() => {
      void router.push('/dashboard')
    }, 2000)

  } catch (err: any) {
    errorMessage.value = translateError(err)
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  // Verificar se usuário está autenticado (vem do link de convite)
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    void router.push('/signin')
    return
  }

  // Pegar email do usuário autenticado
  inviteEmail.value = user.email || ''

  // Buscar dados do convite nos parâmetros da URL
  inviteWorkspaceId.value = route.query.workspace as string
  inviteRole.value = route.query.role as string
  
  // Buscar nome do workspace
  if (inviteWorkspaceId.value) {
    try {
      const { data } = await supabase
        .from('workspaces')
        .select('name')
        .eq('id', inviteWorkspaceId.value)
        .single()
      
      if (data) {
        workspaceName.value = data.name
      }
    } catch (err) {
      console.error('Erro ao buscar workspace:', err)
    }
  }
})
</script>
