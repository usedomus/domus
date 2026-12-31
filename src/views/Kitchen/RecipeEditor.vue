<template>
  <AdminLayout>
    <div class="mx-auto max-w-5xl space-y-6">
      <router-link
        :to="editingId ? `/kitchen/recipes/${editingId}` : '/kitchen/recipes'"
        class="inline-flex h-11 items-center gap-1 rounded-lg pr-2 text-sm text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
      >
        <VIcon name="md-chevronleft" class="h-5 w-5" aria-hidden="true" /> {{ editingId ? 'Voltar pra receita' : 'Casa › Cozinha' }}
      </router-link>
      <h1 class="text-3xl font-semibold text-gray-900 dark:text-white/90">{{ editingId ? 'Editar receita' : 'Nova receita' }}</h1>

      <LoadingSpinner v-if="loading" size="md" />

      <template v-else>
        <!-- Como começar (só na criação) -->
        <PageCard v-if="!editingId" bare>
          <div class="space-y-4">
            <PillTabs v-model="mode" :options="modeOptions" />

            <div v-if="mode === 'cato'" class="space-y-3">
              <label for="recipe-ask" class="block text-sm font-medium text-gray-700 dark:text-gray-200">O que você quer cozinhar?</label>
              <textarea
                id="recipe-ask"
                v-model="request"
                rows="3"
                maxlength="1000"
                placeholder="Ex.: algo com frango e abobrinha, rápido, uma panela só"
                class="w-full rounded-xl border border-gray-300 bg-transparent px-3 py-2.5 text-[15px] text-gray-800 placeholder:text-gray-400 focus:border-brand-500 focus:ring-0 dark:border-gray-700 dark:text-white/90"
              ></textarea>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="c in CONSTRAINTS"
                  :key="c.key"
                  type="button"
                  :class="chip(chosen.includes(c.key))"
                  :aria-pressed="chosen.includes(c.key)"
                  @click="toggleConstraint(c.key)"
                >{{ c.label }}</button>
              </div>
              <AiButton size="md" :loading="generating" :disabled="!request.trim() || generating" @click="generate">
                {{ generating ? 'Pensando…' : 'Gerar 3 ideias' }}
              </AiButton>
              <div v-if="ideas.length" class="space-y-2 border-t border-gray-200 pt-3 dark:border-gray-800">
                <p class="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Ideias do Cato · escolha uma pra revisar</p>
                <button
                  v-for="(idea, idx) in ideas"
                  :key="idx"
                  type="button"
                  class="flex w-full flex-col gap-1 rounded-xl border px-4 py-3 text-left transition-colors"
                  :class="pickedIdea === idx ? 'border-brand-500/60 bg-brand-500/10' : 'border-gray-200 hover:border-gray-400 dark:border-gray-800'"
                  @click="pickIdea(idx)"
                >
                  <span class="text-[15px] font-semibold text-gray-800 dark:text-white/90">{{ idea.title }}</span>
                  <span class="text-sm text-gray-500 dark:text-gray-400">{{ recipeMeta(idea) || `${idea.ingredients.length} ingredientes` }}</span>
                </button>
              </div>
            </div>

            <div v-else-if="mode === 'colar'" class="space-y-3">
              <div class="space-y-3 rounded-xl border border-dashed border-gray-300 p-4 dark:border-gray-700">
                <div>
                  <p class="text-[15px] font-semibold text-gray-800 dark:text-white/90">Vai pedir a receita pra outra IA?</p>
                  <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    Copie o modelo, cole no Gemini ou no ChatGPT e traga a resposta pra cá: a receita vem completa e a IA do Domus lê sem perder nada.
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <label class="sr-only" for="recipe-template-ask">O que você quer cozinhar (opcional)</label>
                  <input
                    id="recipe-template-ask"
                    v-model="templateRequest"
                    maxlength="200"
                    placeholder="O que você quer (opcional). Ex.: lombo de porco na panela de ferro"
                    :class="[inputCls, 'min-w-0 flex-[1_1_260px]']"
                  />
                  <button
                    type="button"
                    class="inline-flex h-11 items-center gap-2 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
                    @click="copyTemplate"
                  >
                    <VIcon name="md-contentpaste" class="h-4 w-4" aria-hidden="true" />
                    {{ templateCopied ? 'Copiado!' : 'Copiar modelo' }}
                  </button>
                </div>
                <details class="text-sm">
                  <summary class="cursor-pointer text-brand-600 dark:text-brand-400">Ver o modelo</summary>
                  <pre class="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-mono text-xs leading-relaxed text-gray-700 dark:bg-gray-950 dark:text-gray-300">{{ templatePrompt }}</pre>
                </details>
              </div>
              <label for="recipe-paste" class="block text-sm font-medium text-gray-700 dark:text-gray-200">Cole a receita (do Gemini, ChatGPT, de um site…)</label>
              <textarea
                id="recipe-paste"
                v-model="pasted"
                rows="8"
                maxlength="15000"
                placeholder="Bobó de camarão&#10;&#10;Ingredientes:&#10;- 500 g de camarão&#10;…&#10;&#10;Modo de preparo:&#10;1. …"
                class="w-full rounded-xl border border-gray-300 bg-transparent px-3 py-2.5 font-mono text-sm text-gray-800 placeholder:text-gray-400 focus:border-brand-500 focus:ring-0 dark:border-gray-700 dark:text-white/90"
              ></textarea>
              <AiButton size="md" :loading="parsing" :disabled="!pasted.trim() || parsing" @click="parsePasted">
                {{ parsing ? 'Lendo…' : 'Ler receita' }}
              </AiButton>
              <p v-if="parseInfo" class="text-sm text-gray-500 dark:text-gray-400">{{ parseInfo }}</p>
            </div>

            <p v-else class="text-sm text-gray-500 dark:text-gray-400">Preencha abaixo. Ingredientes e passos: um por linha.</p>

            <ul v-if="warnings.length" class="list-disc space-y-1 pl-5 text-sm text-warning-600 dark:text-warning-400">
              <li v-for="w in warnings" :key="w">{{ w }}</li>
            </ul>
          </div>
        </PageCard>

        <!-- Formulário (prévia editável) -->
        <form v-if="showForm" class="space-y-6" novalidate @submit.prevent="save">
          <PageCard bare>
            <div class="space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ editingId ? 'Receita' : 'Revise antes de salvar' }}</h2>
                <AiButton size="sm" :loading="cataloging" :disabled="cataloging" title="Preenche proteína, tipo, ingredientes principais e tags que estiverem vazios" @click="fillCatalog">
                  {{ cataloging ? 'Catalogando…' : 'Completar catalogação' }}
                </AiButton>
              </div>

              <div>
                <label for="r-title" :class="labelCls">Título</label>
                <input id="r-title" v-model="draft.title" required maxlength="140" :class="[inputCls, 'text-lg font-semibold']" />
              </div>

              <div class="grid gap-4 sm:grid-cols-3">
                <div>
                  <label for="r-minutes" :class="labelCls">Tempo total (min)</label>
                  <input id="r-minutes" v-model="draft.total_minutes" inputmode="numeric" placeholder="35" :class="inputCls" />
                </div>
                <div>
                  <label for="r-servings" :class="labelCls">Porções</label>
                  <input id="r-servings" v-model="draft.servings" inputmode="numeric" placeholder="4" :class="inputCls" />
                </div>
                <div>
                  <label for="r-difficulty" :class="labelCls">Dificuldade</label>
                  <select id="r-difficulty" v-model="draft.difficulty" :class="inputCls">
                    <option value="">—</option>
                    <option v-for="(label, key) in DIFFICULTY_LABELS" :key="key" :value="key">{{ label }}</option>
                  </select>
                </div>
              </div>

              <div class="grid gap-4 sm:grid-cols-3">
                <div>
                  <label for="r-protein" :class="labelCls">Proteína</label>
                  <select id="r-protein" v-model="draft.protein" :class="inputCls">
                    <option value="">—</option>
                    <option v-for="(label, key) in PROTEIN_LABELS" :key="key" :value="key">{{ label }}</option>
                  </select>
                </div>
                <div>
                  <label for="r-meal" :class="labelCls">Tipo</label>
                  <select id="r-meal" v-model="draft.meal_type" :class="inputCls">
                    <option value="">—</option>
                    <option v-for="(label, key) in MEAL_TYPE_LABELS" :key="key" :value="key">{{ label }}</option>
                  </select>
                </div>
                <div>
                  <label for="r-cuisine" :class="labelCls">Culinária</label>
                  <input id="r-cuisine" v-model="draft.cuisine" maxlength="60" placeholder="Brasileira" :class="inputCls" />
                </div>
              </div>

              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label for="r-main" :class="labelCls">Ingredientes principais <span class="font-normal text-gray-500">(separe por vírgula)</span></label>
                  <input id="r-main" v-model="draft.main_ingredients" placeholder="frango, abobrinha" :class="inputCls" />
                </div>
                <div>
                  <label for="r-tags" :class="labelCls">Tags <span class="font-normal text-gray-500">(separe por vírgula)</span></label>
                  <input id="r-tags" v-model="draft.tags" placeholder="Rápida, Uma panela" :class="inputCls" />
                </div>
              </div>

              <div>
                <span :class="labelCls">Nota <span class="font-normal text-gray-500">(opcional — dá depois de fazer)</span></span>
                <StarRating v-model="draft.rating" />
              </div>
            </div>
          </PageCard>

          <div class="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
            <PageCard bare>
              <div class="space-y-2">
                <label for="r-ingredients" class="text-lg font-semibold text-gray-800 dark:text-white/90">Ingredientes</label>
                <p class="text-sm text-gray-500 dark:text-gray-400">Um por linha: "600 g de peito de frango (em cubos)".</p>
                <textarea id="r-ingredients" v-model="draft.ingredientsText" rows="10" :class="[inputCls, 'h-auto py-2.5 leading-relaxed']"></textarea>
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ countLines(draft.ingredientsText) }} ingredientes</p>
              </div>
            </PageCard>
            <PageCard bare>
              <div class="space-y-2">
                <label for="r-steps" class="text-lg font-semibold text-gray-800 dark:text-white/90">Modo de preparo</label>
                <p class="text-sm text-gray-500 dark:text-gray-400">Um passo por linha, sem numeração.</p>
                <textarea id="r-steps" v-model="draft.stepsText" rows="10" :class="[inputCls, 'h-auto py-2.5 leading-relaxed']"></textarea>
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ countLines(draft.stepsText) }} passos</p>
              </div>
            </PageCard>
          </div>

          <PageCard bare>
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="sm:col-span-2">
                <label for="r-desc" :class="labelCls">Descrição</label>
                <input id="r-desc" v-model="draft.description" maxlength="2000" placeholder="Opcional" :class="inputCls" />
              </div>
              <div>
                <label for="r-equipment" :class="labelCls">Equipamento <span class="font-normal text-gray-500">(separe por vírgula)</span></label>
                <input id="r-equipment" v-model="draft.equipment" placeholder="Air fryer, Panela de pressão" :class="inputCls" />
              </div>
              <div>
                <label for="r-url" :class="labelCls">Link de origem</label>
                <input id="r-url" v-model="draft.source_url" type="url" placeholder="https://…" :class="inputCls" />
              </div>
              <div class="sm:col-span-2">
                <label for="r-notes" :class="labelCls">Minhas anotações</label>
                <textarea id="r-notes" v-model="draft.notes" rows="2" maxlength="4000" :class="[inputCls, 'h-auto py-2.5']"></textarea>
              </div>
              <div v-if="!editingId" class="sm:col-span-2">
                <span :class="labelCls">Foto <span class="font-normal text-gray-500">(opcional)</span></span>
                <div class="flex flex-wrap gap-2">
                  <label class="relative inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5 sm:hidden">
                    <VIcon name="md-photocamera" class="h-4 w-4" aria-hidden="true" />
                    Fotografar
                    <input type="file" accept="image/*" capture="environment" class="sr-only" @change="onPhoto" />
                  </label>
                  <label class="relative inline-flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5">
                    <span class="truncate">{{ photoFile ? photoFile.name : 'Escolher da galeria' }}</span>
                    <input type="file" accept="image/*" class="sr-only" @change="onPhoto" />
                  </label>
                </div>
              </div>
            </div>
          </PageCard>

          <div class="flex flex-wrap justify-end gap-2">
            <router-link
              :to="editingId ? `/kitchen/recipes/${editingId}` : '/kitchen/recipes'"
              class="inline-flex h-11 items-center rounded-xl border border-gray-300 px-5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >Cancelar</router-link>
            <button
              type="submit"
              :disabled="saving"
              class="inline-flex h-11 items-center rounded-xl bg-brand-500 px-5 text-sm font-semibold text-gray-950 hover:bg-brand-600 disabled:opacity-60"
            >{{ saving ? 'Salvando…' : editingId ? 'Salvar alterações' : 'Salvar receita' }}</button>
          </div>
        </form>
      </template>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
// Casa › Cozinha › Nova receita / Editar (docs/14-receitas.md, Fase 5).
// Pedir ao Cato e Colar texto só geram rascunho (function recipe-ai, sempre
// com IA — não existe leitura "por seções" de reserva); quem
// grava é o RPC upsert_recipe_complete ao salvar. v1 sem Estoque.
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageCard from '@/components/ui/PageCard.vue';
import PillTabs from '@/components/ui/PillTabs.vue';
import AiButton from '@/components/ui/AiButton.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import StarRating from '@/components/kitchen/StarRating.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import {
  catalogRecipeAi, generateRecipeIdeasAi, getRecipe, parseRecipeTextAi, saveRecipe, uploadRecipePhoto, validateRecipePhoto,
  type IdeaConstraints,
} from '@/composables/useRecipes';
import {
  DIFFICULTY_LABELS, MEAL_TYPE_LABELS, PROTEIN_LABELS, buildRecipeTemplatePrompt, normalizeRecipeInput, recipeMeta, type RecipeInput,
} from '@/utils/recipes';
import { countLines, draftFromRecipe, draftToRaw, emptyDraft, mergeCatalog, type RecipeDraft } from '@/utils/recipeDraft';

type Mode = 'cato' | 'colar' | 'manual';

const CONSTRAINTS: { key: string; label: string; apply: (c: IdeaConstraints) => void }[] = [
  { key: '30min', label: 'Até 30 min', apply: (c) => { c.max_minutes = 30; } },
  { key: '2p', label: '2 porções', apply: (c) => { c.servings = 2; } },
  { key: 'airfryer', label: 'Air fryer', apply: (c) => { c.equipment = [...(c.equipment ?? []), 'air fryer']; } },
  { key: 'semlactose', label: 'Sem lactose', apply: (c) => { c.diet = [...(c.diet ?? []), 'sem lactose']; } },
  { key: 'vegetariano', label: 'Vegetariano', apply: (c) => { c.diet = [...(c.diet ?? []), 'vegetariano']; } },
  { key: 'leve', label: 'Leve', apply: (c) => { c.diet = [...(c.diet ?? []), 'leve'] } },
];

const modeOptions = [
  { value: 'cato', label: 'Pedir ao Cato' },
  { value: 'colar', label: 'Colar texto' },
  { value: 'manual', label: 'Escrever na mão' },
];

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const editingId = computed(() => (route.params.id as string | undefined) ?? null);
const initialMode = (['cato', 'colar', 'manual'] as Mode[]).includes(route.query.modo as Mode) ? (route.query.modo as Mode) : 'cato';
const mode = ref<Mode>(initialMode);
const loading = ref(false);
const draft = ref<RecipeDraft>(emptyDraft());
const hasDraft = ref(false);
const warnings = ref<string[]>([]);

const request = ref('');
const chosen = ref<string[]>([]);
const generating = ref(false);
const ideas = ref<RecipeInput[]>([]);
const pickedIdea = ref<number | null>(null);

const pasted = ref('');
const templateRequest = ref('');
const templateCopied = ref(false);
const templatePrompt = computed(() => buildRecipeTemplatePrompt(templateRequest.value));
const parsing = ref(false);
const parseInfo = ref('');

const cataloging = ref(false);
const saving = ref(false);
const photoFile = ref<File | null>(null);

const showForm = computed(() => !!editingId.value || mode.value === 'manual' || hasDraft.value);

const labelCls = 'mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-200';
const inputCls = 'h-11 w-full rounded-xl border border-gray-300 bg-transparent px-3 text-[15px] text-gray-800 placeholder:text-gray-400 focus:border-brand-500 focus:ring-0 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';
const chip = (on: boolean) => [
  'inline-flex h-9 items-center rounded-full border px-3 text-sm transition-colors',
  on ? 'border-brand-500/60 bg-brand-500/15 font-semibold text-brand-600 dark:text-brand-400' : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300',
];

const sourceForMode = (m: Mode) => (m === 'cato' ? 'cato' : m === 'colar' ? 'paste' : 'manual');

const toggleConstraint = (key: string) => {
  chosen.value = chosen.value.includes(key) ? chosen.value.filter((k) => k !== key) : [...chosen.value, key];
};

const useRecipe = (r: RecipeInput, extraWarnings: string[] = []) => {
  draft.value = draftFromRecipe(r);
  warnings.value = extraWarnings;
  hasDraft.value = true;
};

const generate = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  const constraints: IdeaConstraints = {};
  CONSTRAINTS.filter((c) => chosen.value.includes(c.key)).forEach((c) => c.apply(constraints));
  generating.value = true;
  ideas.value = [];
  pickedIdea.value = null;
  try {
    const res = await generateRecipeIdeasAi(ws, request.value.trim(), constraints);
    ideas.value = res.ideas;
    if (res.ideas.length) pickIdea(0);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível gerar ideias.');
  } finally {
    generating.value = false;
  }
};

const pickIdea = (idx: number) => {
  pickedIdea.value = idx;
  useRecipe(ideas.value[idx]);
};

const parsePasted = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  parsing.value = true;
  parseInfo.value = '';
  try {
    const res = await parseRecipeTextAi(ws, pasted.value);
    if (res.errors.length) {
      warnings.value = [...res.errors, ...res.warnings];
      parseInfo.value = 'A IA não achou uma receita nesse texto. Confira se tem ingredientes ou modo de preparo.';
      return;
    }
    useRecipe(res.recipe, res.warnings);
    parseInfo.value = 'Lido pela IA. Revise os campos abaixo.';
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível ler o texto.');
  } finally {
    parsing.value = false;
  }
};

// Clipboard API precisa de contexto seguro e permissão; no WebView do app ou
// em navegador antigo cai no textarea + execCommand.
const copyTemplate = async () => {
  const text = templatePrompt.value;
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(area);
  }
  if (!ok) return toast.error('Não consegui copiar. Abra "Ver o modelo" e copie na mão.');
  templateCopied.value = true;
  toast.success('Modelo copiado. Cole na outra IA e traga a resposta pra cá.');
  setTimeout(() => { templateCopied.value = false; }, 2500);
};

const fillCatalog = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  const normalized = normalizeRecipeInput(draftToRaw(draft.value));
  if (normalized.errors.length) return toast.error(normalized.errors.join(' '));
  cataloging.value = true;
  try {
    const res = await catalogRecipeAi(ws, normalized.recipe);
    if (!res.aiConfigured) return toast.error('IA não configurada neste espaço (Configurações › IA).');
    draft.value = mergeCatalog(draft.value, res.recipe);
    toast.success('Catalogação completada nos campos vazios.');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível catalogar.');
  } finally {
    cataloging.value = false;
  }
};

const onPhoto = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';
  if (!file) return;
  const invalid = validateRecipePhoto(file);
  if (invalid) return toast.error(invalid);
  photoFile.value = file;
};

const save = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  const normalized = normalizeRecipeInput(draftToRaw(draft.value));
  if (normalized.errors.length) return toast.error(normalized.errors.join(' '));
  saving.value = true;
  try {
    if (editingId.value) {
      await saveRecipe(ws, { id: editingId.value, ...normalized.recipe });
      toast.success('Receita atualizada.');
      void router.replace(`/kitchen/recipes/${editingId.value}`);
      return;
    }
    const res = await saveRecipe(ws, { ...normalized.recipe, source: sourceForMode(mode.value) });
    if (photoFile.value) {
      try {
        await uploadRecipePhoto(ws, res.id, photoFile.value, null);
      } catch (err) {
        toast.error(`Receita salva, mas a foto não foi: ${err instanceof Error ? err.message : 'erro'}`);
      }
    }
    toast.success('Receita salva na Cozinha.');
    void router.replace(`/kitchen/recipes/${res.id}`);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a receita.');
  } finally {
    saving.value = false;
  }
};

const loadForEdit = async () => {
  const id = editingId.value;
  if (!id || !currentWorkspace.value) return;
  loading.value = true;
  try {
    const r = await getRecipe(id);
    if (r.workspace_id !== currentWorkspace.value.id) throw new Error('Receita de outro espaço.');
    draft.value = draftFromRecipe(r);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Receita não encontrada.');
    void router.replace('/kitchen/recipes');
  } finally {
    loading.value = false;
  }
};

watch(mode, (m) => {
  void router.replace({ query: { ...route.query, modo: m } });
  warnings.value = [];
  if (m === 'manual' && !hasDraft.value) draft.value = emptyDraft();
});

watch([editingId, () => currentWorkspace.value?.id], loadForEdit, { immediate: true });
</script>
