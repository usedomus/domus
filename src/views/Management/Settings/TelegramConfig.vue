<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="space-y-6">
      <PageCard title="Vínculos ativos">
        <LoadingSpinner v-if="loadingLinks" size="md" />

        <div v-else-if="links.length" class="divide-y divide-gray-100 dark:divide-gray-700">
          <div v-for="link in links" :key="link.id" class="flex items-center justify-between py-3 first:pt-0 last:pb-0">
            <div>
              <p class="text-sm font-medium text-gray-800 dark:text-white/90">
                <span class="mr-2 inline-block h-2 w-2 rounded-full bg-success-500 align-middle"></span>
                {{ linkTitle(link) }}
                <span
                  class="ml-2 rounded-full px-2 py-0.5 align-middle text-xs font-medium"
                  :class="isGroup(link) ? 'bg-brand-500/15 text-brand-600 dark:text-brand-400' : 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300'"
                >{{ isGroup(link) ? 'Grupo' : 'Conversa pessoal' }}</span>
              </p>
              <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Desde {{ formatDate(link.linked_at) }}</p>
            </div>
            <div class="flex items-center gap-4">
              <label class="flex items-center gap-2 cursor-pointer" :title="'Enviar notificações (fatura, orçamento, estoque etc) pro Telegram'">
                <span class="text-xs text-gray-500 dark:text-gray-400">Notificações</span>
                <input type="checkbox" :checked="link.notify_enabled" class="sr-only peer" @change="toggleNotify(link, ($event.target as HTMLInputElement).checked)" />
                <span
                  class="w-9 h-5 rounded-full transition-colors duration-200 relative after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-gray-600"
                  :class="link.notify_enabled ? 'bg-brand-500 after:translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
                ></span>
              </label>
              <Button variant="outline" size="sm" :on-click="() => (unlinkTarget = link)" icon="unlink">Desvincular</Button>
            </div>
          </div>
        </div>

        <p v-else class="text-sm text-gray-500 dark:text-gray-400">Nenhum chat do Telegram vinculado ainda.</p>
      </PageCard>

      <PageCard title="Vincular novo chat">
        <div v-if="!pairing" class="space-y-3">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gera um código de 6 dígitos, válido por 10 minutos, pra vincular seu Telegram a essa casa.
          </p>
          <Button variant="primary" size="sm" :disabled="generating" :on-click="generateCode">
            {{ generating ? 'Gerando...' : 'Gerar código' }}
          </Button>
        </div>

        <div v-else class="space-y-4">
          <div>
            <p class="text-sm text-gray-500 dark:text-gray-400 mb-2">Código (válido por 10 minutos):</p>
            <p class="text-3xl font-bold tracking-widest text-gray-800 dark:text-white/90">{{ pairing.code }}</p>
          </div>

          <a
            v-if="pairing.deep_link"
            :href="pairing.deep_link"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-gray-950 hover:bg-brand-600"
          >
            Abrir no Telegram
          </a>
          <p v-else class="text-sm text-amber-600 dark:text-amber-400">
            Bot ainda não configurado (falta TELEGRAM_BOT_USERNAME) — copie o código e mande "/start {{ pairing.code }}" direto pro bot.
          </p>

          <p class="text-sm text-gray-500 dark:text-gray-400">
            Se não tiver o botão acima, procure o bot do Domus no Telegram e mande <code>/start {{ pairing.code }}</code> pra ele.
          </p>

          <Button variant="outline" size="sm" :on-click="() => (pairing = null)" icon="cancel">Fechar</Button>
        </div>
      </PageCard>

      <PageCard title="O que dá pra fazer pelo Telegram">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Depois de vinculado, o mesmo Cato do app responde por lá — perguntar saldo, registrar transação, dar
          baixa ou entrada de estoque etc. Ações que gravam alguma coisa chegam com os botões
          Confirmar e Cancelar e só são executadas depois da sua confirmação (responder "sim" ou "não" também vale).
        </p>
      </PageCard>
    </div>

    <ConfirmModal
      :show="!!unlinkTarget"
      title="Desvincular Telegram"
      message="Esse chat deixa de conseguir falar com o Cato até vincular de novo."
      confirm-label="Desvincular"
      confirming-label="Desvinculando..."
      :loading="unlinking"
      @cancel="unlinkTarget = null"
      @confirm="confirmUnlink"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import { useNotification } from '@/composables/useNotification';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';

interface ChannelLink {
  id: string;
  external_id: string;
  linked_at: string;
  display_name: string | null;
  chat_type: string | null;
  chat_title: string | null;
  notify_enabled: boolean;
}

const currentPageTitle = ref('Telegram');
const { success, error: notifyError } = useNotification();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const loadingLinks = ref(true);
const links = ref<ChannelLink[]>([]);
const generating = ref(false);
const pairing = ref<{ code: string; expires_at: string; deep_link: string | null } | null>(null);
const unlinkTarget = ref<ChannelLink | null>(null);
const unlinking = ref(false);

// Vínculos antigos ainda não têm chat_type (preenchido na próxima mensagem); ids de grupo são negativos.
const isGroup = (link: ChannelLink) =>
  link.chat_type ? link.chat_type === 'group' || link.chat_type === 'supergroup' : link.external_id.startsWith('-');

const linkTitle = (link: ChannelLink) =>
  isGroup(link) ? link.chat_title || 'Grupo do Telegram' : link.display_name || 'Telegram vinculado';

const formatDate = (value: string) => new Date(value).toLocaleDateString('pt-BR');

const callPairing = (body: Record<string, unknown>) =>
  callEdgeFunction('channel-pairing', { ...body, workspaceId: currentWorkspace.value?.id });

const fetchLinks = async () => {
  if (!currentWorkspace.value) return;
  loadingLinks.value = true;
  try {
    const result = await callPairing({ action: 'list' });
    links.value = result.links || [];
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar os vínculos.');
  } finally {
    loadingLinks.value = false;
  }
};

const generateCode = async () => {
  generating.value = true;
  try {
    pairing.value = await callPairing({ action: 'generate' });
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível gerar o código.');
  } finally {
    generating.value = false;
  }
};

const confirmUnlink = async () => {
  if (!unlinkTarget.value) return;
  unlinking.value = true;
  try {
    await callPairing({ action: 'unlink', linkId: unlinkTarget.value.id });
    success('Desvinculado', 'Chat do Telegram desvinculado.');
    unlinkTarget.value = null;
    await fetchLinks();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível desvincular.');
  } finally {
    unlinking.value = false;
  }
};

const toggleNotify = async (link: ChannelLink, enabled: boolean) => {
  const previous = link.notify_enabled;
  link.notify_enabled = enabled;
  try {
    await callPairing({ action: 'set_notify_enabled', linkId: link.id, enabled });
  } catch (err: unknown) {
    link.notify_enabled = previous;
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível alterar.');
  }
};

onMounted(fetchLinks);
</script>
