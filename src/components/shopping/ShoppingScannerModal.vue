<template>
  <Teleport to="body">
    <div v-if="show" class="fixed inset-0 z-[99999] flex flex-col bg-[#1b1a19]">
      <div class="relative z-10 flex h-16 shrink-0 items-center gap-2 px-3">
        <button
          type="button"
          aria-label="Fechar leitor"
          class="flex h-11 w-11 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10"
          @click="close"
        >
          <VIcon name="md-close" class="h-5 w-5" />
        </button>
        <h2 class="flex-1 text-center text-sm font-semibold text-white">Aponte pro código de barras</h2>
        <span class="w-11" />
      </div>

      <div v-if="cameraError" class="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <VIcon name="md-videocamoff-round" class="h-14 w-14 text-red-400" />
        <p class="text-sm text-white/70">{{ cameraError }}</p>
        <Button variant="primary" size="sm" icon="camera" :on-click="startCamera">Tentar a câmera de novo</Button>
      </div>
      <div v-else class="relative flex min-h-0 flex-1 items-center justify-center">
        <video ref="videoRef" class="absolute inset-0 h-full w-full object-cover" muted playsinline></video>
        <div class="relative h-[170px] w-[290px] rounded-2xl border-[3px] border-brand-500">
          <span class="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-brand-500/80" />
        </div>
      </div>

      <div class="relative z-10 space-y-3 p-3 pb-6">
        <div v-if="state === 'looking-up'" class="rounded-2xl bg-gray-900 p-4 text-sm text-white/80">Procurando {{ code }}…</div>

        <div v-else-if="result" class="surface-dark space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <div class="flex items-start gap-2">
            <div class="min-w-0 flex-1">
              <p class="text-[17px] font-semibold text-white">{{ result.name }}</p>
              <p class="text-xs text-white/60">{{ code }}<template v-if="result.estoque"> · no estoque</template></p>
            </div>
            <span v-if="result.listItem" class="text-sm font-semibold text-success-400">{{ result.listItem.checked ? 'já marcado' : 'na lista' }}</span>
          </div>
          <label v-if="!result.listItem" class="block">
            <span class="sr-only">Nome do item</span>
            <input v-model="result.name" class="h-11 w-full rounded-lg border border-white/20 bg-white/5 px-3 text-sm text-white" />
          </label>
          <div class="flex gap-2">
            <template v-if="result.listItem && !result.listItem.checked">
              <button type="button" class="h-12 flex-1 rounded-xl bg-brand-500 text-base font-bold text-gray-900" @click="checkFound">Marcar</button>
            </template>
            <button
              v-else-if="!result.listItem"
              type="button"
              class="h-12 flex-1 rounded-xl bg-brand-500 text-base font-bold text-gray-900"
              :disabled="!result.name.trim()"
              @click="addFound"
            >Adicionar e marcar</button>
            <button type="button" class="h-12 rounded-xl border border-white/20 px-4 text-sm text-white" @click="resume">Ler outro</button>
          </div>
        </div>

        <form class="flex gap-2" @submit.prevent="submitManual">
          <label class="flex-1">
            <span class="sr-only">Código de barras</span>
            <input v-model="manualCode" inputmode="numeric" placeholder="Ou digite o código" class="h-11 w-full rounded-lg border border-white/20 bg-white/5 px-3 text-sm text-white placeholder-white/40" />
          </label>
          <button type="submit" class="h-11 rounded-lg border border-white/20 px-4 text-sm text-white disabled:opacity-40" :disabled="!manualCode.trim()">Buscar</button>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// Leitor da lista de compras: produto na lista → marcar; fora da lista →
// adicionar e marcar (nome do estoque pelo código, ou do catálogo Open Food
// Facts). Mesmo leitor (ZXing) do estoque.
import { nextTick, onBeforeUnmount, ref, toRef, watch } from 'vue';
import { useOverlayHistory } from '@/composables/useOverlayHistory';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import Button from '@/components/ui/Button.vue';
import { findEstoqueByEan, lookupProductName, type EstoqueOption, type ShoppingItem } from '@/composables/useShopping';

const props = defineProps<{ show: boolean; workspaceId: string | null; items: ShoppingItem[] }>();
const emit = defineEmits<{
  close: [];
  check: [item: ShoppingItem];
  'add-and-check': [input: { name: string; estoque_item_id: string | null; category_id: string | null }];
}>();

const HINTS = new Map();
HINTS.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128]);

const videoRef = ref<HTMLVideoElement | null>(null);
const state = ref<'scanning' | 'looking-up' | 'found'>('scanning');
const code = ref('');
const manualCode = ref('');
const cameraError = ref('');
const result = ref<{ name: string; estoque: EstoqueOption | null; listItem: ShoppingItem | null } | null>(null);
let controls: IScannerControls | null = null;

const stopCamera = () => {
  try { controls?.stop(); } catch { /* já parado */ }
  controls = null;
};

const startCamera = async () => {
  stopCamera();
  cameraError.value = '';
  await nextTick();
  try {
    if (!videoRef.value) throw new Error('sem vídeo');
    const reader = new BrowserMultiFormatReader(HINTS);
    controls = await reader.decodeFromVideoDevice(undefined, videoRef.value, (r) => {
      if (r && state.value === 'scanning') void handleCode(r.getText());
    });
  } catch (err) {
    cameraError.value = (err as { name?: string })?.name === 'NotFoundError'
      ? 'Nenhuma câmera encontrada nesse aparelho. Digite o código abaixo.'
      : 'Sem acesso à câmera. Libere nas configurações do navegador ou digite o código abaixo.';
  }
};

const handleCode = async (ean: string) => {
  if (!props.workspaceId) return;
  state.value = 'looking-up';
  code.value = ean;
  result.value = null;
  try {
    const estoque = await findEstoqueByEan(props.workspaceId, ean);
    const listItem = estoque ? props.items.find((i) => i.estoque_item_id === estoque.id && !i.checked) ?? props.items.find((i) => i.estoque_item_id === estoque.id) ?? null : null;
    const name = estoque?.name ?? (await lookupProductName(ean).catch(() => null)) ?? '';
    result.value = { name, estoque, listItem };
  } catch {
    result.value = { name: '', estoque: null, listItem: null };
  } finally {
    state.value = 'found';
  }
};

const resume = () => {
  result.value = null;
  state.value = 'scanning';
};

const checkFound = () => {
  if (result.value?.listItem) emit('check', result.value.listItem);
  resume();
};

const addFound = () => {
  if (!result.value?.name.trim()) return;
  emit('add-and-check', { name: result.value.name.trim(), estoque_item_id: result.value.estoque?.id ?? null, category_id: result.value.estoque?.category_id ?? null });
  resume();
};

const submitManual = () => {
  const ean = manualCode.value.replace(/\D/g, '');
  manualCode.value = '';
  if (ean) void handleCode(ean);
};

const close = () => {
  stopCamera();
  emit('close');
};

// Voltar (botão/gesto do sistema) fecha o leitor.
useOverlayHistory(toRef(props, 'show'), close);

watch(() => props.show, (show) => {
  if (show) {
    resume();
    void startCamera();
  } else stopCamera();
});
onBeforeUnmount(stopCamera);
</script>
