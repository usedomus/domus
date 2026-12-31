<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <div class="mb-6 flex items-center justify-between">
        <div>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie seus espaços de trabalho.
          </p>
        </div>
        <div class="text-sm text-gray-500 dark:text-gray-400">
          {{ ownedWorkspaces }}/3 espaços próprios
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <CardGrid v-else>
        <ListCard v-for="workspace in workspaces" :key="workspace.id">
          <div class="flex items-start justify-between mb-4">
            <div class="flex-1">
              <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                {{ workspace.name }}
              </h4>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                Criado em {{ formatDate(workspace.created_at) }}
              </p>
            </div>
            <div class="flex items-center gap-1">
              <span
                v-if="workspace.is_current"
                class="px-2 py-1 text-xs font-medium text-green-700 bg-green-100 rounded-full dark:text-green-400 dark:bg-green-900/20"
              >
                Atual
              </span>
              <IconButton
                v-if="workspace.user_role === 'owner' || workspace.user_role === 'admin'"
                icon="edit"
                title="Editar espaço"
                @click="router.push(`/settings/my-spaces/${workspace.id}/edit`)"
              />
              <IconButton
                v-if="workspaces.length > 1 && workspace.user_role === 'owner'"
                icon="delete"
                variant="danger"
                :title="workspace.is_current ? 'Não é possível excluir o espaço atual' : 'Excluir espaço'"
                :class="workspace.is_current ? 'opacity-30 pointer-events-none' : ''"
                @click="confirmDelete(workspace)"
              />
            </div>
          </div>

          <div class="space-y-2 text-sm text-gray-600 dark:text-gray-400">
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
              <span>{{ workspace.member_count || 1 }} membro(s)</span>
            </div>
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 00-2-2z" />
              </svg>
              <span>{{ translateCatoMode(workspace.cato_mode) }}</span>
            </div>
          </div>

          <div class="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
            <button
              @click="selectWorkspace(workspace)"
              :disabled="workspace.is_current || workspace.selecting"
              class="w-full px-4 py-2 text-sm font-medium text-gray-950 bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <div v-if="workspace.selecting" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              {{ workspace.selecting ? 'Selecionando...' : workspace.is_current ? 'Workspace Atual' : 'Selecionar' }}
            </button>
          </div>
        </ListCard>

        <!-- Card para criar novo workspace -->
        <div
          v-if="ownedWorkspaces < 3"
          class="relative p-6 bg-gray-50 border-2 border-dashed border-gray-300 rounded-xl hover:border-gray-400 transition-colors dark:bg-gray-800/50 dark:border-gray-600 dark:hover:border-gray-500 cursor-pointer"
          @click="router.push('/settings/my-spaces/new')"
        >
          <div class="flex flex-col items-center justify-center text-center py-8">
            <svg class="w-12 h-12 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
            <h4 class="text-lg font-semibold text-gray-600 dark:text-gray-300 mb-2">
              Novo Espaço
            </h4>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Criar um novo workspace
            </p>
          </div>
        </div>
      </CardGrid>
    </PageCard>

    <!-- Modal de Edição -->
    <BaseModal :show="editModal.show" size="sm" title="Editar Workspace" @close="closeEditModal" :footer-close="false">
        <form id="workspace-edit-form" @submit.prevent="saveWorkspace" class="space-y-4">
          <div>
            <label for="myspaces-nome-do-workspace" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Nome do Workspace
            </label>
            <input id="myspaces-nome-do-workspace"
              v-model="editModal.form.name"
              type="text"
              required
              maxlength="50"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <p class="text-xs text-gray-500 mt-1">{{ editModal.form.name.length }}/50 caracteres</p>
          </div>

          <div>
            <label for="myspaces-modo-do-cato" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Modo do Cato
            </label>
            <select id="myspaces-modo-do-cato"
              v-model="editModal.form.cato_mode"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            >
              <option value="standard">Padrão</option>
              <option value="sarcastic">Sarcástico</option>
              <option value="mentor">Mentor</option>
            </select>
          </div>

          <div>
            <label for="myspaces-objetivos-financeiros" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Objetivos Financeiros
            </label>
            <textarea id="myspaces-objetivos-financeiros"
              v-model="editModal.form.financial_goals"
              rows="3"
              placeholder="Descreva seus objetivos financeiros..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            ></textarea>
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeEditModal">Cancelar</Button>
            <Button type="submit" form="workspace-edit-form" variant="primary" size="sm" icon="save" :disabled="editModal.loading">
              {{ editModal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Criação -->
    <BaseModal :show="createModal.show" size="sm" title="Novo Workspace" @close="closeCreateModal" :footer-close="false">
        <form id="workspace-create-form" @submit.prevent="createWorkspace" class="space-y-4">
          <div>
            <label for="myspaces-nome-do-workspace-2" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Nome do Workspace
            </label>
            <input id="myspaces-nome-do-workspace-2"
              v-model="createModal.form.name"
              type="text"
              required
              maxlength="50"
              placeholder="Ex: Casa, Trabalho, Família..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <p class="text-xs text-gray-500 mt-1">{{ createModal.form.name.length }}/50 caracteres</p>
          </div>

          <div>
            <label for="myspaces-modo-do-cato-2" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Modo do Cato
            </label>
            <select id="myspaces-modo-do-cato-2"
              v-model="createModal.form.cato_mode"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            >
              <option value="standard">Padrão</option>
              <option value="sarcastic">Sarcástico</option>
              <option value="mentor">Mentor</option>
            </select>
          </div>

          <div>
            <label for="myspaces-objetivos-financeiros-2" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Objetivos Financeiros
            </label>
            <textarea id="myspaces-objetivos-financeiros-2"
              v-model="createModal.form.financial_goals"
              rows="3"
              placeholder="Descreva seus objetivos financeiros..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            ></textarea>
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeCreateModal">Cancelar</Button>
            <Button type="submit" form="workspace-create-form" variant="primary" size="sm" :disabled="createModal.loading">
              {{ createModal.loading ? 'Criando...' : 'Criar Workspace' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Workspace"
      :message="`Tem certeza que deseja excluir o workspace: &quot;${deleteModal.workspace?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteWorkspace"
    >
      <template #extra>
        <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita e todos os dados serão perdidos.</p>
      </template>
    </ConfirmModal>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from "vue";
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import PageCard from "@/components/ui/PageCard.vue";
import LoadingSpinner from "@/components/ui/LoadingSpinner.vue";
import CardGrid from "@/components/ui/CardGrid.vue";
import ListCard from "@/components/ui/ListCard.vue";
import IconButton from "@/components/ui/IconButton.vue";
import BaseModal from "@/components/ui/BaseModal.vue";
import ConfirmModal from "@/components/ui/ConfirmModal.vue";
import Button from "@/components/ui/Button.vue";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/composables/useAuth";
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from 'pinia';

interface Workspace {
  id: string;
  name: string;
  created_at: string;
  cato_mode?: string;
  financial_goals?: string;
  member_count?: number;
  user_role?: string;
  is_current?: boolean;
  selecting?: boolean;
}

const currentPageTitle = ref("Meus Espaços");
const { user } = useAuth();
const router = useRouter();
const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { warning: showWarning, error: showError, success: showSuccess } = useToast();
const loading = ref(false);
const workspaces = ref<Workspace[]>([]);
const ownedWorkspaces = ref(0);

const editModal = ref<{
  show: boolean;
  loading: boolean;
  workspace: Workspace | null;
  form: { name: string; cato_mode: string; financial_goals: string };
}>({
  show: false,
  loading: false,
  workspace: null,
  form: {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  }
});

const createModal = ref<{
  show: boolean;
  loading: boolean;
  form: { name: string; cato_mode: string; financial_goals: string };
}>({
  show: false,
  loading: false,
  form: {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  }
});

const deleteModal = ref<{ show: boolean; loading: boolean; workspace: Workspace | null }>({
  show: false,
  loading: false,
  workspace: null
});

const fetchWorkspaces = async () => {
  if (!user.value) return;

  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('workspace_members')
      .select(`
        workspace:workspaces(*),
        role
      `)
      .eq('user_id', user.value.id)
      .order('workspace(name)', { ascending: true });

    if (error) throw error;

    // Marcar workspace atual baseado na store
    // supabase-js sem Database types tipa o embed workspace:workspaces(*) como
    // array por padrão (não sabe que é FK many-to-one) — na prática é 1 objeto.
    workspaces.value = ((data ?? []).map((item: any) => ({
      ...item.workspace,
      user_role: item.role,
      is_current: currentWorkspace.value?.id === item.workspace.id
    })) || []) as Workspace[];
    
    // Contar apenas workspaces onde é owner
    ownedWorkspaces.value = workspaces.value.filter(w => w.user_role === 'owner').length;
    
    console.log('Workspaces carregados:', workspaces.value.length, 'Próprios:', ownedWorkspaces.value);
  } catch (err) {
    console.error('Erro ao buscar workspaces:', err);
    showError('Erro ao carregar workspaces');
  } finally {
    loading.value = false;
  }
};

const translateCatoMode = (mode: string | undefined) => {
  const translations: Record<string, string> = {
    'standard': 'Padrão',
    'sarcastic': 'Sarcástico',
    'mentor': 'Mentor'
  };
  return (mode && translations[mode]) || 'Padrão';
};

const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString('pt-BR');
};

const selectWorkspace = (workspace: any) => {
  // Adicionar estado de loading
  workspace.selecting = true;
  
  // 1. Guarda no estado global + LocalStorage
  workspaceStore.setWorkspace(workspace);
  
  // 2. Atualiza a lista para mostrar o novo workspace atual
  workspaces.value = workspaces.value.map(ws => ({
    ...ws,
    is_current: ws.id === workspace.id,
    selecting: false // Remove loading de todos
  }));
  
  showSuccess(`Workspace "${workspace.name}" selecionado!`);
  console.log('Workspace selecionado:', workspace.name);
  // 3. Redireciona para o resumo
  void router.push('/dashboard');
};

const openEditModal = (workspace: any) => {
  editModal.value.workspace = workspace;
  editModal.value.form = {
    name: workspace.name,
    cato_mode: workspace.cato_mode || 'standard',
    financial_goals: workspace.financial_goals || ''
  };
  editModal.value.show = true;
};

const closeEditModal = () => {
  editModal.value.show = false;
  editModal.value.workspace = null;
  editModal.value.form = {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  };
  if (route.name === 'MySpacesEdit') void router.push('/settings/my-spaces');
};

const saveWorkspace = async () => {
  const workspace = editModal.value.workspace;
  if (!workspace) return;

  // Validação de nome duplicado
  const duplicateName = workspaces.value.find(ws =>
    ws.name.toLowerCase() === editModal.value.form.name.toLowerCase() &&
    ws.id !== workspace.id
  );

  if (duplicateName) {
    showError('Já existe um workspace com este nome');
    return;
  }

  const isCurrentWorkspace = currentWorkspace.value?.id === workspace.id;

  editModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('workspaces')
      .update({
        name: editModal.value.form.name,
        cato_mode: editModal.value.form.cato_mode,
        financial_goals: editModal.value.form.financial_goals
      })
      .eq('id', workspace.id);

    if (error) throw error;

    // Atualizar lista local
    await fetchWorkspaces();
    closeEditModal();
    
    showSuccess('Workspace atualizado com sucesso!');
    
    // Se editou o workspace atual, vai para home
    if (isCurrentWorkspace) {
      void router.push('/');
    }
  } catch (err) {
    console.error('Erro ao salvar workspace:', err);
    showError('Erro ao salvar workspace');
    editModal.value.loading = false;
  }
};

const openCreateModal = () => {
  if (workspaces.value.length >= 3) {
    showWarning('Você já atingiu o limite de 3 workspaces.');
    if (route.name === 'MySpacesNew') void router.push('/settings/my-spaces');
    return;
  }
  createModal.value.show = true;
};

const closeCreateModal = () => {
  createModal.value.show = false;
  createModal.value.form = {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  };
  if (route.name === 'MySpacesNew') void router.push('/settings/my-spaces');
};

// Abre o modal certo com base na rota — cobre link direto (a lista já
// carregada ou ainda carregando, por isso reage a `workspaces` também).
watch(
  [() => route.name, () => route.params.id, workspaces],
  () => {
    if (route.name === 'MySpacesNew') {
      openCreateModal();
    } else if (route.name === 'MySpacesEdit' && route.params.id) {
      const workspace = workspaces.value.find((w) => w.id === route.params.id);
      if (workspace) openEditModal(workspace);
    }
  },
  { immediate: true }
);

const createWorkspace = async () => {
  if (!user.value) return;

  // Validação de nome duplicado
  const duplicateName = workspaces.value.find(ws => 
    ws.name.toLowerCase() === createModal.value.form.name.toLowerCase()
  );
  
  if (duplicateName) {
    showError('Já existe um workspace com este nome');
    return;
  }

  createModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('workspaces')
      .insert({
        name: createModal.value.form.name,
        owner_id: user.value.id,
        cato_mode: createModal.value.form.cato_mode,
        financial_goals: createModal.value.form.financial_goals
      });

    if (error) throw error;

    // Atualizar lista
    await fetchWorkspaces();
    closeCreateModal();
    showSuccess('Workspace criado com sucesso!');
  } catch (err) {
    console.error('Erro ao criar workspace:', err);
    showError('Erro ao criar workspace');
  } finally {
    createModal.value.loading = false;
  }
};

const confirmDelete = (workspace: any) => {
  if (workspace.is_current) {
    showWarning('Não é possível excluir o workspace atual. Selecione outro workspace primeiro.');
    return;
  }
  deleteModal.value.workspace = workspace;
  deleteModal.value.show = true;
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.workspace = null;
};

const deleteWorkspace = async () => {
  const workspace = deleteModal.value.workspace;
  if (!workspace) return;

  const isCurrentWorkspace = currentWorkspace.value?.id === workspace.id;

  deleteModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('workspaces')
      .delete()
      .eq('id', workspace.id);

    if (error) throw error;

    // Se o workspace excluído era o atual, limpa da store e vai para home
    if (isCurrentWorkspace) {
      workspaceStore.clearWorkspace();
      void router.push('/');
      return;
    }

    // Atualizar lista
    await fetchWorkspaces();
    closeDeleteModal();
    showSuccess('Workspace excluído com sucesso!');
  } catch (err) {
    console.error('Erro ao excluir workspace:', err);
    showError('Erro ao excluir workspace');
    deleteModal.value.loading = false;
  }
};

onMounted(() => {
  void fetchWorkspaces();
});
</script>
