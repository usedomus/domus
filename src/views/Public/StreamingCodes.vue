<template>
  <div class="surface-dark min-h-screen bg-gray-950 px-5 py-7 text-white/90">
    <div class="mx-auto flex max-w-sm flex-col">
      <div class="mb-7 flex items-center gap-2">
        <div class="flex h-6 w-6 items-center justify-center rounded-[7px] bg-brand-500 text-[13px] font-extrabold text-gray-950">D</div>
        <span class="text-sm font-semibold text-gray-500">Domus · Streaming</span>
      </div>

      <template v-if="!invalid">
        <h1 class="mb-1 text-xl font-bold">Códigos de login</h1>
        <div class="mb-6 flex items-center gap-2">
          <p class="text-sm text-gray-500">Atualiza em {{ countdown }}s</p>
          <button
            type="button"
            class="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:text-white/90 disabled:opacity-50"
            aria-label="Atualizar agora"
            :disabled="loading"
            @click="forceRefresh"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :class="{ 'animate-spin': loading }"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><polyline points="21 3 21 9 15 9"></polyline></svg>
          </button>
        </div>

        <LoadingSpinner v-if="loading" size="md" />

        <div v-else-if="!codes.length" class="rounded-2xl border border-gray-800 bg-gray-900 p-5 text-sm text-gray-500">
          Nenhum código recente.
        </div>

        <div v-else class="flex flex-col gap-3">
          <div
            v-for="row in codes"
            :key="row.service"
            class="flex items-center gap-3.5 rounded-2xl border border-gray-800 bg-gray-900 p-4.5"
            :class="{ 'opacity-40': isExpired(row) }"
          >
            <div class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold" :style="{ background: badgeBg(row.service), color: badgeFg(row.service) }">
              {{ SERVICE_INITIALS[row.service] || row.service.slice(0, 1).toUpperCase() }}
            </div>
            <div class="min-w-0 flex-1">
              <div class="mb-0.5 text-xs font-medium uppercase tracking-wide text-gray-500">
                {{ SERVICE_LABELS[row.service] || row.service }}
              </div>
              <a v-if="row.code_type === 'link'" :href="row.code" target="_blank" rel="noopener" class="font-mono text-lg font-bold text-brand-400 underline">
                Abrir link
              </a>
              <div v-else class="font-mono text-[26px] font-bold tracking-wide text-white/95">{{ row.code }}</div>
            </div>
            <button
              v-if="row.code_type !== 'link'"
              type="button"
              class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-gray-800 text-gray-500 transition-colors hover:border-gray-700 hover:text-white/90"
              :aria-label="`Copiar código ${row.code}`"
              @click="copyCode(row)"
            >
              <svg v-if="copiedService !== row.service" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              <svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </button>
            <div class="flex flex-col items-end whitespace-nowrap text-xs">
              <span class="text-gray-500">{{ formatAgo(row.received_at) }}</span>
              <span :class="isExpired(row) ? 'text-error-500 font-medium' : 'text-gray-600'">
                {{ isExpired(row) ? 'expirado' : `expira em ${formatRemaining(row)}` }}
              </span>
            </div>
          </div>
        </div>

        <p class="mt-10 text-center text-[11px] text-gray-700">
          só o código atual de cada serviço · nada mais do Domus fica visível aqui
        </p>
      </template>

      <template v-else>
        <div class="mt-16 flex flex-col items-center gap-3 text-center">
          <div class="flex h-12 w-12 items-center justify-center rounded-full bg-error-500/10">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#f43f5e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          </div>
          <h1 class="text-[17px] font-bold">Link inválido ou expirado</h1>
          <p class="max-w-[260px] text-sm text-gray-500">Peça pra quem te mandou gerar um link novo.</p>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import { supabaseUrl } from '@/lib/supabase';

interface CurrentCode {
  service: string;
  code: string;
  code_type: 'code' | 'link';
  received_at: string;
}

const SERVICE_LABELS: Record<string, string> = {
  netflix: 'Netflix',
  disney: 'Disney+',
  prime: 'Prime Video',
  hbomax: 'HBO Max',
};
const SERVICE_INITIALS: Record<string, string> = {
  netflix: 'N',
  disney: 'D+',
  prime: 'P',
  hbomax: 'M',
};
const SERVICE_BADGE: Record<string, { bg: string; fg: string }> = {
  netflix: { bg: 'rgba(244,63,94,0.15)', fg: '#fb7185' },
  disney: { bg: 'rgba(99,102,241,0.15)', fg: '#a5b4fc' },
  prime: { bg: 'rgba(14,165,233,0.15)', fg: '#7dd3fc' },
  hbomax: { bg: 'rgba(168,85,247,0.15)', fg: '#d8b4fe' },
};
const badgeBg = (service: string) => SERVICE_BADGE[service]?.bg ?? 'rgba(161,161,170,0.15)';
const badgeFg = (service: string) => SERVICE_BADGE[service]?.fg ?? '#d4d4d8';

const route = useRoute();
const loading = ref(true);
const invalid = ref(false);
const codes = ref<CurrentCode[]>([]);
const countdown = ref(10);
const copiedService = ref<string | null>(null);
const now = ref(Date.now());
let pollTimer: ReturnType<typeof setInterval> | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

const CODE_VALIDITY_MS = 15 * 60 * 1000;

const remainingMs = (row: CurrentCode) => new Date(row.received_at).getTime() + CODE_VALIDITY_MS - now.value;
const isExpired = (row: CurrentCode) => remainingMs(row) <= 0;
const formatRemaining = (row: CurrentCode) => {
  const ms = Math.max(0, remainingMs(row));
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
};

const copyCode = async (row: CurrentCode) => {
  try {
    await navigator.clipboard.writeText(row.code);
  } catch {
    return;
  }
  copiedService.value = row.service;
  if (copiedTimer) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    copiedService.value = null;
  }, 1500);
};

const formatAgo = (iso: string) => {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'agora';
  if (diffMin === 1) return 'há 1 min';
  return `há ${diffMin} min`;
};

const load = async () => {
  const token = String(route.params.token || '');
  if (!token) {
    invalid.value = true;
    loading.value = false;
    return;
  }
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/streaming-code-public?token=${encodeURIComponent(token)}`);
    if (response.status === 404) {
      invalid.value = true;
      return;
    }
    const data = await response.json();
    if (!response.ok || data?.ok === false) {
      invalid.value = true;
      return;
    }
    codes.value = data.current || [];
  } catch {
    // Falha de rede momentânea — mantém o que já tinha na tela, tenta de novo no próximo poll.
  } finally {
    loading.value = false;
    countdown.value = 10;
  }
};

const startPolling = () => {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(load, 10000);
};

const forceRefresh = () => {
  void load();
  startPolling();
};

onMounted(() => {
  void load();
  startPolling();
  tickTimer = setInterval(() => {
    countdown.value = countdown.value > 0 ? countdown.value - 1 : 0;
    now.value = Date.now();
  }, 1000);
});
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
  if (tickTimer) clearInterval(tickTimer);
  if (copiedTimer) clearTimeout(copiedTimer);
});
</script>
