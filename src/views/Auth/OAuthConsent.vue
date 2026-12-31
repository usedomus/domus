<template>
  <FullScreenLayout>
    <div ref="vantaRef" class="fixed inset-0 w-screen h-dvh"></div>
    <div class="relative p-4 z-1 sm:p-0">
      <div class="relative flex flex-col justify-center w-full h-dvh">
        <div class="relative z-10 w-full max-w-md p-6 mx-auto my-auto rounded-2xl border border-white/10 bg-white/10 backdrop-blur-md dark:bg-white/5 sm:p-8">
          <div v-if="loading" class="flex items-center justify-center gap-3 py-10 text-sm text-gray-600 dark:text-gray-300">
            <div class="animate-spin rounded-full h-5 w-5 border-b-2 border-brand-500"></div>
            Carregando pedido de acesso…
          </div>

          <div v-else-if="fatalError" class="space-y-4">
            <h1 class="font-semibold text-gray-800 text-title-sm dark:text-white/90">Não deu pra autorizar</h1>
            <p class="p-3 text-sm text-red-700 rounded-lg bg-red-50 dark:bg-red-900/20 dark:text-red-300">{{ fatalError }}</p>
            <p class="text-sm text-gray-500 dark:text-gray-400">Volte ao app que pediu o acesso e tente conectar de novo.</p>
          </div>

          <div v-else-if="details" class="space-y-5">
            <div>
              <h1 class="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90">Conectar ao Domus</h1>
              <p class="text-sm text-gray-600 dark:text-gray-300">
                <strong>{{ clientName }}</strong> quer acessar o Domus em seu nome.
              </p>
            </div>

            <div class="p-3 space-y-1 text-sm rounded-lg bg-gray-50 dark:bg-white/[0.04]">
              <p class="text-gray-700 dark:text-gray-300"><span class="text-gray-500 dark:text-gray-400">Conta:</span> {{ details.user?.email }}</p>
              <p v-if="redirectHost" class="text-gray-700 dark:text-gray-300 break-all"><span class="text-gray-500 dark:text-gray-400">Site do app:</span> {{ redirectHost }}</p>
            </div>

            <div>
              <label for="oauth-workspace" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">Espaço que o app vai acessar</label>
              <select
                id="oauth-workspace"
                v-model="workspaceId"
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                <option v-for="w in workspaces" :key="w.id" :value="w.id">{{ w.name }} · {{ roleLabel(w.role) }}</option>
              </select>
            </div>

            <McpPermissionPicker
              v-model="canWrite"
              legend="O que ele pode fazer"
              read-desc="Consultar saldos, lançamentos, faturas, A pagar e agenda."
              :write-desc="isViewer ? 'Também gravar na casa: compras, estoque, receitas e agenda. Seu papel é Visualizador: finanças, só consulta.' : 'Também criar, editar e apagar lançamentos, categorias, tags, assinaturas e eventos.'"
            />
            <p class="text-sm text-gray-500 dark:text-gray-400">Mude a permissão ou desconecte quando quiser em Configurações › Integrações (MCP).</p>

            <p v-if="actionError" class="p-3 text-sm text-red-700 rounded-lg bg-red-50 dark:bg-red-900/20 dark:text-red-300">{{ actionError }}</p>

            <div class="flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                :disabled="submitting"
                class="h-11 flex-1 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
                @click="deny"
              >Recusar</button>
              <button
                type="button"
                :disabled="submitting || !workspaceId"
                class="h-11 flex-1 rounded-lg bg-brand-500 text-sm font-medium text-gray-950 hover:bg-brand-600 disabled:opacity-50 flex items-center justify-center gap-2"
                @click="approve"
              >
                <div v-if="submitting" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                Autorizar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </FullScreenLayout>
</template>

<script setup lang="ts">
// Tela de consentimento do OAuth 2.1 do Supabase Auth (Authentication › OAuth
// Server, caminho /oauth/consent). Usada pelo conector do claude.ai pro MCP do
// Domus: a pessoa escolhe o espaço (gravado em mcp_oauth_workspaces por
// client_id, migration 20261105144433) e aprova; o Supabase devolve o código
// pro app pelo redirect_url. Login antes: o guard do router manda pra /signin
// e volta pra cá (src/utils/authRedirect.ts).
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import FullScreenLayout from '@/components/layout/FullScreenLayout.vue'
import McpPermissionPicker from '@/components/settings/McpPermissionPicker.vue'
import { useVanta } from '@/composables/useVanta'
import { useWorkspaceStore } from '@/stores/workspace'
import { supabase } from '@/lib/supabase'

interface WorkspaceOption { id: string; name: string; role: string }
interface AuthorizationDetails {
  authorization_id: string
  redirect_url?: string
  client: { id: string; name?: string; uri?: string; logo_uri?: string }
  user?: { id: string; email: string }
  scope?: string
}

const route = useRoute()
const store = useWorkspaceStore()
const vantaRef = ref(null)
useVanta(vantaRef)

const loading = ref(true)
const submitting = ref(false)
const fatalError = ref('')
const actionError = ref('')
const details = ref<AuthorizationDetails | null>(null)
const workspaces = ref<WorkspaceOption[]>([])
const workspaceId = ref('')

const authorizationId = computed(() => (typeof route.query.authorization_id === 'string' ? route.query.authorization_id : ''))
// client.id = claim client_id do access token (lido na edge function mcp).
const clientId = computed(() => details.value?.client?.id ?? '')
const clientName = computed(() => details.value?.client?.name || 'Um app')
const redirectHost = computed(() => {
  const uri = details.value?.client?.uri
  if (!uri) return ''
  try { return new URL(uri).host } catch { return uri }
})
const selected = computed(() => workspaces.value.find((w) => w.id === workspaceId.value))
const isViewer = computed(() => selected.value?.role === 'viewer')
const canWrite = ref(false)

const ROLE_LABELS: Record<string, string> = { owner: 'Proprietário', admin: 'Administrador', member: 'Membro', viewer: 'Visualizador' }
const roleLabel = (role: string) => ROLE_LABELS[role] ?? role

const goTo = (url: string) => { window.location.assign(url) }
const errorText = (err: unknown, fallback: string): string => {
  const message = (err as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : fallback
}

interface MemberRow { role: string; workspace: { id: string; name: string | null } | null }

async function loadWorkspaces(userId: string) {
  const { data, error } = await supabase
    .from('workspace_members')
    .select('role, workspace:workspaces(id, name)')
    .eq('user_id', userId)
  if (error) throw error
  workspaces.value = ((data ?? []) as unknown as MemberRow[])
    .filter((m) => !!m.workspace?.id)
    .map((m) => ({ id: m.workspace!.id, name: m.workspace!.name ?? 'Espaço', role: m.role }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const current = store.currentWorkspace?.id
  workspaceId.value = workspaces.value.find((w) => w.id === current)?.id ?? workspaces.value[0]?.id ?? ''
}

onMounted(async () => {
  try {
    if (!authorizationId.value) {
      fatalError.value = 'Pedido de acesso sem authorization_id.'
      return
    }
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId.value)
    if (error) throw error
    const info = data as unknown as AuthorizationDetails
    // Já autorizado antes (mesmo app e escopos): o Supabase devolve só o redirect.
    if (info?.redirect_url && !info?.authorization_id) {
      goTo(info.redirect_url)
      return
    }
    details.value = info
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) throw new Error('Sessão expirada — entre de novo.')
    await loadWorkspaces(auth.user.id)
    if (!workspaces.value.length) fatalError.value = 'Você não participa de nenhum espaço no Domus ainda.'
  } catch (err: unknown) {
    console.error('Erro no consentimento OAuth:', err)
    fatalError.value = errorText(err, 'Pedido de acesso inválido ou expirado.')
  } finally {
    loading.value = false
  }
})

async function approve() {
  if (!workspaceId.value || !clientId.value) {
    actionError.value = 'Escolha um espaço.'
    return
  }
  submitting.value = true
  actionError.value = ''
  try {
    const { error: saveError } = await supabase.rpc('set_mcp_oauth_workspace', {
      p_client_id: clientId.value,
      p_workspace_id: workspaceId.value,
      p_client_name: clientName.value,
      p_can_write: canWrite.value,
    })
    if (saveError) throw saveError
    const { data, error } = await supabase.auth.oauth.approveAuthorization(authorizationId.value, { skipBrowserRedirect: true })
    if (error) throw error
    goTo(data.redirect_url)
  } catch (err: unknown) {
    console.error('Erro ao autorizar app:', err)
    actionError.value = errorText(err, 'Não consegui autorizar — tente de novo.')
    submitting.value = false
  }
}

async function deny() {
  submitting.value = true
  actionError.value = ''
  try {
    const { data, error } = await supabase.auth.oauth.denyAuthorization(authorizationId.value, { skipBrowserRedirect: true })
    if (error) throw error
    goTo(data.redirect_url)
  } catch (err: unknown) {
    console.error('Erro ao recusar app:', err)
    actionError.value = errorText(err, 'Não consegui recusar — feche esta aba.')
    submitting.value = false
  }
}
</script>
