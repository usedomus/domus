// Receitas no Cato (app, Telegram — texto e áudio — e MCP). Plano:
// docs/14-receitas.md (Fase 3). Banco: migration 20261108224456_recipes.
//
// Leitura: search_recipes, get_recipe. Escrita (propose_* → confirmação no
// chat/Telegram; no MCP vira save_recipe, update_recipe, log_cooked,
// add_recipe_to_shopping e delete_recipe, que gravam na hora).
// v1 sem Estoque: nada aqui consulta estoque_*.
//
// Tenant: o Cato/MCP usam service_role, que passa pela checagem de acesso dos
// RPCs. Por isso toda receita é resolvida AQUI filtrando workspace_id antes
// de qualquer RPC que recebe só o id.

import type { WorkspaceAi } from './ai-client.ts'
import { applyCatalog, catalogRecipe } from './ai-recipes.ts'
import { activeLists, pickList, SHOPPING_APP_URL } from './cato-shopping.ts'
import {
  DIFFICULTY_LABELS,
  formatQuantity,
  INGREDIENT_UNIT_HINT,
  MEAL_TYPE_LABELS,
  needsCatalog,
  normalizeDifficulty,
  normalizeMealType,
  normalizeProtein,
  normalizeRecipeInput,
  PROTEIN_LABELS,
  type RecipeInput,
  recipeMeta,
  recipeToText,
  recipeUrl,
  buildRecipeCard,
  toRpcRecipe,
  TO_TASTE_UNIT,
} from './recipes.ts'

export type RecipeOrigin = 'cato' | 'mcp'

const DEFAULT_LIST_NAME = 'Compras'

export const RECIPES_PROMPT = `
    RECEITAS (Casa › Cozinha — search_recipes / get_recipe /
    propose_save_recipe / propose_update_recipe / propose_log_cooked /
    propose_add_recipe_to_shopping / propose_delete_recipe): o livro de
    receitas da família. "O que tenho de receita com frango?" →
    search_recipes. "Me passa a do frango xadrez" → get_recipe. Quando você
    der uma receita completa na conversa (ingredientes + preparo), ofereça
    salvar; "salva essa receita" ou receita colada de outra IA →
    propose_save_recipe com ingredientes separados (qty, unit, name) e passos
    sem numeração; nota só se o usuário disser. Antes de criar uma receita do
    zero, veja com search_recipes se já existe uma parecida. "Fiz hoje o
    risoto, nota 4" → propose_log_cooked. "Põe os ingredientes do bobó na
    lista" → propose_add_recipe_to_shopping (só os ingredientes que o usuário
    disser, ou todos). Nesta versão as receitas NÃO olham o estoque: não use
    ferramentas de estoque pra sugerir, salvar ou cozinhar receita e não diga
    o que "tem em casa". Nunca invente nota, tempo ou porções que o usuário
    ou a receita não deram.
`

const proteinList = Object.keys(PROTEIN_LABELS)
const mealList = Object.keys(MEAL_TYPE_LABELS)
const difficultyList = Object.keys(DIFFICULTY_LABELS)

const recipeRef = {
  recipe_id: { type: 'string', description: 'Id da receita (de search_recipes)' },
  recipe_name: { type: 'string', description: 'Nome (ou parte) da receita, se não tiver o id' },
}

const ingredientSchema = {
  type: 'object',
  properties: {
    qty: { type: 'string', description: 'Quantidade (opcional): "600", "1,5", "1/2", faixa "6 a 8" ou "a gosto"' },
    unit: { type: 'string', description: `Unidade (opcional), escrita como na receita: ${INGREDIENT_UNIT_HINT}` },
    name: { type: 'string', description: 'Ingrediente, sem quantidade nem unidade (ex.: "peito de frango")' },
    note: { type: 'string', description: 'Observação (opcional): "em cubos", "picado"' },
  },
  required: ['name'],
}

const recipeFields = {
  description: { type: 'string', description: 'Descrição curta (opcional)' },
  servings: { type: 'integer', description: 'Porções (1 a 100)' },
  total_minutes: { type: 'integer', description: 'Tempo total em minutos' },
  difficulty: { type: 'string', enum: difficultyList, description: 'Dificuldade' },
  protein: { type: 'string', enum: proteinList, description: 'Proteína principal' },
  meal_type: { type: 'string', enum: mealList, description: 'Tipo de refeição' },
  cuisine: { type: 'string', description: 'Culinária (ex.: "Brasileira", "Chinesa")' },
  main_ingredients: { type: 'array', items: { type: 'string' }, description: '1 a 5 ingredientes que definem o prato, minúsculas' },
  tags: { type: 'array', items: { type: 'string' }, description: 'Rótulos curtos (ex.: "Rápida", "Air fryer")' },
  equipment: { type: 'array', items: { type: 'string' }, description: 'Equipamentos usados (ex.: "Air fryer", "Panela de pressão")' },
  rating: { type: 'integer', minimum: 1, maximum: 5, description: 'Nota de 1 a 5 (só se o usuário disser)' },
  notes: { type: 'string', description: 'Anotações pessoais' },
  source_url: { type: 'string', description: 'Link de origem (opcional)' },
  ingredients: { type: 'array', items: ingredientSchema, description: 'Ingredientes, um por item' },
  steps: { type: 'array', items: { type: 'string' }, description: 'Modo de preparo, um passo por item, sem numeração' },
}

export const RECIPE_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'search_recipes',
      description: 'Busca no livro de receitas do espaço por texto (nome, ingrediente, tag — sem diferenciar acento) e filtros. Sem nada, lista as mais bem avaliadas.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Texto livre (ex.: "abobrinha", "risoto")' },
          protein: { type: 'string', enum: proteinList, description: 'Proteína principal' },
          main_ingredients: { type: 'array', items: { type: 'string' }, description: 'Todos precisam estar na receita' },
          meal_type: { type: 'string', enum: mealList, description: 'Tipo de refeição' },
          max_minutes: { type: 'integer', description: 'Tempo total máximo, em minutos' },
          min_rating: { type: 'integer', minimum: 1, maximum: 5, description: 'Nota mínima, de 1 a 5' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Tags da receita' },
          never_cooked: { type: 'boolean', description: 'true = só as que ainda não foram feitas' },
          sort: { type: 'string', enum: ['relevance', 'rating', 'recent', 'most_cooked', 'quickest'], description: 'relevance = relevância, rating = nota, recent = mais recentes, most_cooked = mais feitas, quickest = mais rápidas' },
          limit: { type: 'integer', minimum: 1, maximum: 25, description: 'Máximo de resultados, até 25' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_recipe',
      description: 'Receita completa (ingredientes, preparo, nota, anotações, histórico). servings recalcula as quantidades.',
      parameters: { type: 'object', properties: { ...recipeRef, servings: { type: 'integer', minimum: 1, maximum: 100, description: 'Porções desejadas: recalcula as quantidades' } }, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_save_recipe',
      description: 'Propõe salvar uma receita nova no livro de receitas (Casa › Cozinha). Catalogação que faltar (proteína, tipo, ingredientes principais, tags) o Domus completa. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: { type: 'object', properties: { title: { type: 'string', description: 'Nome da receita' }, ...recipeFields }, required: ['title', 'ingredients'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_recipe',
      description: 'Propõe editar uma receita: nota, anotações, tags, catalogação, porções, tempo; ingredients/steps substituem a lista inteira; new_title renomeia. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: { type: 'object', properties: { ...recipeRef, new_title: { type: 'string', description: 'Nome novo da receita' }, ...recipeFields }, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_log_cooked',
      description: 'Propõe registrar que a receita foi feita (hoje ou em date), com nota opcional que vira a nota da receita. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...recipeRef,
          rating: { type: 'integer', minimum: 1, maximum: 5, description: 'Nota de 1 a 5 (só se o usuário disser)' },
          date: { type: 'string', description: 'YYYY-MM-DD (padrão: hoje)' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_add_recipe_to_shopping',
      description: 'Propõe mandar ingredientes de uma receita pra lista de compras (os citados em ingredients, ou todos). Item igual ainda não marcado é somado. Sem list_name usa a lista ativa mais recente. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...recipeRef,
          ingredients: { type: 'array', items: { type: 'string' }, description: 'Nomes (ou parte) dos ingredientes; vazio = todos' },
          list_name: { type: 'string', description: 'Nome (ou parte) da lista' },
          servings: { type: 'integer', minimum: 1, maximum: 100, description: 'Recalcula as quantidades' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_delete_recipe',
      description: 'Propõe apagar uma receita (não dá pra desfazer). Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: { type: 'object', properties: { ...recipeRef }, required: [] },
    },
  },
]

// deno-lint-ignore no-explicit-any
type Db = any

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

interface RecipeRefRow { id: string; title: string }

// Receita do espaço por id ou nome (exato vence parte; ambíguo vira erro).
export async function resolveRecipe(supabase: Db, workspaceId: string, args: { recipe_id?: unknown; recipe_name?: unknown }): Promise<{ recipe?: RecipeRefRow; error?: string }> {
  const id = typeof args?.recipe_id === 'string' ? args.recipe_id.trim() : ''
  if (id) {
    const { data, error } = await supabase.from('recipes').select('id, title').eq('id', id).eq('workspace_id', workspaceId).maybeSingle()
    if (error) return { error: error.message }
    return data ? { recipe: data } : { error: 'Receita não encontrada neste espaço.' }
  }
  const name = typeof args?.recipe_name === 'string' ? args.recipe_name.trim() : ''
  if (!name) return { error: 'Diga qual receita (recipe_id ou recipe_name).' }
  const { data, error } = await supabase
    .from('recipes').select('id, title').eq('workspace_id', workspaceId).ilike('title', `%${escapeLike(name)}%`).limit(10)
  if (error) return { error: error.message }
  const rows = (data ?? []) as RecipeRefRow[]
  const exact = rows.filter((r) => plain(r.title) === plain(name))
  if (exact.length === 1) return { recipe: exact[0] }
  if (rows.length === 1) return { recipe: rows[0] }
  if (!rows.length) return { error: `Nenhuma receita com "${name}". Use search_recipes pra procurar.` }
  return { error: `Mais de uma receita bate com "${name}": ${rows.map((r) => `"${r.title}"`).join(', ')}. Diga qual.` }
}

function validDate(value: unknown): string | null | 'invalid' {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'invalid'
  const d = new Date(`${value}T12:00:00-03:00`)
  if (Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86_400_000) return 'invalid'
  return value
}

// Campos que propose_update_recipe aceita (chave do RPC).
const UPDATE_KEYS = ['description', 'servings', 'total_minutes', 'difficulty', 'protein', 'meal_type', 'cuisine', 'main_ingredients',
  'tags', 'equipment', 'rating', 'notes', 'source_url', 'ingredients', 'steps'] as const

const FIELD_LABELS: Record<string, string> = {
  title: 'título', description: 'descrição', servings: 'porções', total_minutes: 'tempo', difficulty: 'dificuldade', protein: 'proteína',
  meal_type: 'tipo', cuisine: 'culinária', main_ingredients: 'ingredientes principais', tags: 'tags', equipment: 'equipamento',
  rating: 'nota', notes: 'anotações', source_url: 'link', ingredients: 'ingredientes', steps: 'modo de preparo',
}

// deno-lint-ignore no-explicit-any
function describeChange(key: string, value: any): string {
  if (Array.isArray(value)) {
    if (key === 'ingredients' || key === 'steps') return `${FIELD_LABELS[key]} (${value.length})`
    return `${FIELD_LABELS[key]} → ${value.join(', ') || 'nenhum'}`
  }
  if (key === 'protein') return `proteína → ${PROTEIN_LABELS[value] ?? value}`
  if (key === 'meal_type') return `tipo → ${MEAL_TYPE_LABELS[value] ?? value}`
  if (key === 'difficulty') return `dificuldade → ${DIFFICULTY_LABELS[value] ?? value}`
  if (key === 'notes' || key === 'description') return `${FIELD_LABELS[key]} atualizadas`
  return `${FIELD_LABELS[key]} → ${value}`
}

// deno-lint-ignore no-explicit-any
export function buildRecipeExecutors(supabase: Db, workspaceId: string, ai: WorkspaceAi | null): Record<string, (args: any) => Promise<any>> {
  return {
    // deno-lint-ignore no-explicit-any
    search_recipes: async (args: any) => {
      const protein = args?.protein ? normalizeProtein(args.protein) : null
      if (args?.protein && !protein) return { error: `Proteína inválida. Use: ${proteinList.join(', ')}.` }
      const meal = args?.meal_type ? normalizeMealType(args.meal_type) : null
      if (args?.meal_type && !meal) return { error: `Tipo de prato inválido. Use: ${mealList.join(', ')}.` }
      const limit = Math.min(Math.max(Number(args?.limit) || 10, 1), 25)
      const { data, error } = await supabase.rpc('search_recipes', {
        p_workspace_id: workspaceId,
        p_query: typeof args?.query === 'string' && args.query.trim() ? args.query.trim() : null,
        p_protein: protein,
        p_main_ingredients: Array.isArray(args?.main_ingredients) ? args.main_ingredients.filter((x: unknown) => typeof x === 'string') : null,
        p_meal_type: meal,
        p_max_minutes: Number(args?.max_minutes) > 0 ? Math.round(Number(args.max_minutes)) : null,
        p_min_rating: Number(args?.min_rating) >= 1 ? Math.min(Math.round(Number(args.min_rating)), 5) : null,
        p_tags: Array.isArray(args?.tags) ? args.tags.filter((x: unknown) => typeof x === 'string') : null,
        p_never_cooked: typeof args?.never_cooked === 'boolean' ? args.never_cooked : null,
        p_sort: typeof args?.sort === 'string' ? args.sort : null,
        p_limit: limit,
        p_offset: 0,
      })
      if (error) return { error: error.message }
      // deno-lint-ignore no-explicit-any
      const items = (data?.items ?? []) as any[]
      return {
        total: data?.total ?? items.length,
        ui_block: items.length ? recipesBlock(items.slice(0, 6), data?.total ?? items.length) : undefined,
        recipes: items.map((r) => ({
          id: r.id,
          title: r.title,
          meta: recipeMeta(r),
          cooked: r.cooked_count ? `feita ${r.cooked_count}x` : 'nunca feita',
          main_ingredients: r.main_ingredients,
          tags: r.tags,
          url: recipeUrl(r.id),
        })),
        note: !items.length ? 'Nenhuma receita encontrada.' : (data?.total ?? 0) > items.length ? `Mostrando ${items.length} de ${data.total}.` : undefined,
      }
    },

    // deno-lint-ignore no-explicit-any
    get_recipe: async (args: any) => {
      const found = await resolveRecipe(supabase, workspaceId, args)
      if (found.error || !found.recipe) return { error: found.error }
      const servings = Number(args?.servings) >= 1 ? Math.min(Math.round(Number(args.servings)), 100) : null
      const { data, error } = await supabase.rpc('get_recipe', { p_recipe_id: found.recipe.id, p_servings: servings })
      if (error) return { error: error.message }
      return { recipe: data, text: recipeToText(data), url: recipeUrl(found.recipe.id), ui_block: recipesBlock([data], 1) }
    },

    // deno-lint-ignore no-explicit-any
    propose_save_recipe: async (args: any) => {
      const normalized = normalizeRecipeInput(args)
      if (normalized.errors.length) return { error: normalized.errors.join(' ') }
      let recipe: RecipeInput = normalized.recipe
      if (needsCatalog(recipe) && ai) recipe = applyCatalog(recipe, await catalogRecipe(recipe, ai))

      const { data: same } = await supabase
        .from('recipes').select('id, title').eq('workspace_id', workspaceId).ilike('title', escapeLike(recipe.title)).limit(1)
      const duplicate = (same ?? [])[0] as RecipeRefRow | undefined

      const notes = [
        duplicate ? `Já existe uma receita "${duplicate.title}" — vai ficar uma segunda com o mesmo nome.` : null,
        ...normalized.warnings,
      ].filter(Boolean)
      return {
        requires_confirmation: true,
        action: 'save_recipe',
        summary: `Salvar a receita "${recipe.title}" na Cozinha (${recipe.ingredients.length} ingredientes, ${recipe.steps.length} passos).${notes.length ? ` ${notes.join(' ')}` : ''}`,
        payload: { recipe },
        card: buildRecipeCard(recipe),
      }
    },

    // deno-lint-ignore no-explicit-any
    propose_update_recipe: async (args: any) => {
      const found = await resolveRecipe(supabase, workspaceId, args)
      if (found.error || !found.recipe) return { error: found.error }

      // Normaliza reaproveitando a regra da criação (título/passos fictícios
      // só pra passar na validação; só as chaves enviadas entram).
      const normalized = normalizeRecipeInput({ title: 'x', steps: ['x'], ...args, ...(args?.new_title ? { title: args.new_title } : {}) })
      if (args?.protein && !normalized.recipe.protein) return { error: `Proteína inválida. Use: ${proteinList.join(', ')}.` }
      if (args?.meal_type && !normalized.recipe.meal_type) return { error: `Tipo de prato inválido. Use: ${mealList.join(', ')}.` }
      if (args?.difficulty && !normalizeDifficulty(args.difficulty)) return { error: `Dificuldade inválida. Use: ${difficultyList.join(', ')}.` }
      if (args?.rating != null && normalized.recipe.rating == null) return { error: 'Nota precisa ser de 1 a 5.' }

      // deno-lint-ignore no-explicit-any
      const changes: Record<string, any> = {}
      if (typeof args?.new_title === 'string' && args.new_title.trim()) changes.title = normalized.recipe.title
      for (const key of UPDATE_KEYS) {
        if (args?.[key] !== undefined) changes[key] = normalized.recipe[key]
      }
      if (Array.isArray(args?.ingredients) && !changes.ingredients.length) return { error: 'A lista de ingredientes nova está vazia.' }
      if (!Object.keys(changes).length) return { error: 'Diga o que mudar na receita.' }

      return {
        requires_confirmation: true,
        action: 'update_recipe',
        summary: `Atualizar "${found.recipe.title}": ${Object.entries(changes).map(([k, v]) => describeChange(k, v)).join('; ')}.`,
        payload: { recipe_id: found.recipe.id, title: found.recipe.title, changes },
      }
    },

    // deno-lint-ignore no-explicit-any
    propose_log_cooked: async (args: any) => {
      const found = await resolveRecipe(supabase, workspaceId, args)
      if (found.error || !found.recipe) return { error: found.error }
      const rating = args?.rating == null || args.rating === '' ? null : Number(args.rating)
      if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return { error: 'Nota precisa ser de 1 a 5.' }
      const date = validDate(args?.date)
      if (date === 'invalid') return { error: 'Data inválida (use YYYY-MM-DD, até hoje).' }
      const when = date ? `em ${date.split('-').reverse().join('/')}` : 'hoje'
      return {
        requires_confirmation: true,
        action: 'log_recipe_cooked',
        summary: `Registrar que você fez "${found.recipe.title}" ${when}${rating ? `, nota ${rating}` : ''}.`,
        payload: { recipe_id: found.recipe.id, title: found.recipe.title, rating, cooked_at: date ? `${date}T12:00:00-03:00` : null },
      }
    },

    // deno-lint-ignore no-explicit-any
    propose_add_recipe_to_shopping: async (args: any) => {
      const found = await resolveRecipe(supabase, workspaceId, args)
      if (found.error || !found.recipe) return { error: found.error }
      const { data: ingredients, error } = await supabase
        .from('recipe_ingredients').select('id, name, qty, qty_max, unit').eq('recipe_id', found.recipe.id).eq('workspace_id', workspaceId).order('position')
      if (error) return { error: error.message }
      const all = (ingredients ?? []) as { id: string; name: string; qty: number | null; qty_max: number | null; unit: string | null }[]
      if (!all.length) return { error: `"${found.recipe.title}" não tem ingredientes cadastrados.` }

      const wanted = Array.isArray(args?.ingredients) ? args.ingredients.filter((n: unknown): n is string => typeof n === 'string' && !!n.trim()) : []
      let picked = all
      if (wanted.length) {
        const chosen = new Map<string, { id: string; name: string }>()
        const missing: string[] = []
        for (const w of wanted) {
          const pw = plain(w)
          const exact = all.filter((i) => plain(i.name) === pw)
          const hits = exact.length ? exact : all.filter((i) => plain(i.name).includes(pw))
          if (hits.length === 1) chosen.set(hits[0].id, hits[0])
          else if (!hits.length) missing.push(w)
          else return { error: `"${w}" bate com mais de um ingrediente: ${hits.map((h) => h.name).join(', ')}.` }
        }
        if (missing.length) return { error: `Não achei na receita: ${missing.join(', ')}. Ingredientes: ${all.map((i) => i.name).join(', ')}.` }
        picked = all.filter((i) => chosen.has(i.id))
      }

      const lists = await activeLists(supabase, workspaceId)
      const list = pickList(lists, args?.list_name)
      if (list.error) return { error: list.error }
      const servings = Number(args?.servings) >= 1 ? Math.min(Math.round(Number(args.servings)), 100) : null
      const listName = list.list?.name ?? DEFAULT_LIST_NAME
      return {
        requires_confirmation: true,
        action: 'add_recipe_to_shopping',
        summary: `Mandar ${picked.length} ${picked.length === 1 ? 'ingrediente' : 'ingredientes'} de "${found.recipe.title}" pra lista "${listName}"${list.list ? '' : ' (nova)'}${servings ? `, pra ${servings} porções` : ''}.`,
        payload: {
          recipe_id: found.recipe.id,
          title: found.recipe.title,
          list_id: list.list?.id ?? null,
          list_name: listName,
          ingredient_ids: wanted.length ? picked.map((i) => i.id) : null,
          servings,
        },
        card: {
          title: `Lista "${listName}"`,
          subtitle: `Da receita ${found.recipe.title}`,
          // Vai pra lista a ponta maior da faixa; "a gosto" entra sem quantidade.
          items: picked.slice(0, 20).map((i) => ({ label: i.name, value: formatQuantity({ qty: i.qty_max ?? i.qty, unit: i.unit === TO_TASTE_UNIT ? null : i.unit }) || '—' })),
          footer: picked.length > 20 ? `+ ${picked.length - 20} ingredientes` : null,
        },
      }
    },

    // deno-lint-ignore no-explicit-any
    propose_delete_recipe: async (args: any) => {
      const found = await resolveRecipe(supabase, workspaceId, args)
      if (found.error || !found.recipe) return { error: found.error }
      return {
        requires_confirmation: true,
        action: 'delete_recipe',
        summary: `Apagar a receita "${found.recipe.title}" (com ingredientes, preparo e histórico). Não dá pra desfazer.`,
        payload: { recipe_id: found.recipe.id, title: found.recipe.title },
      }
    },
  }
}

// Bloco visual do chat (CatoRecipes.vue): cartão por receita com link pra
// Casa › Cozinha. O MCP tira ui_block do JSON (mcp-server.ts).
// deno-lint-ignore no-explicit-any
export function recipesBlock(items: any[], total: number) {
  return {
    type: 'recipes',
    total,
    recipes: items.map((r) => ({
      id: r.id,
      title: r.title,
      meta: recipeMeta(r),
      cooked: r.cooked_count ? `feita ${r.cooked_count}x` : 'nunca feita',
      tags: Array.isArray(r.tags) ? r.tags.slice(0, 3) : [],
      path: `/kitchen/recipes/${r.id}`,
    })),
  }
}

// Garante que a receita do payload é deste espaço antes de gravar.
async function assertRecipeInWorkspace(supabase: Db, workspaceId: string, recipeId: string): Promise<{ id: string; title: string; photo_path: string | null }> {
  const { data, error } = await supabase.from('recipes').select('id, title, photo_path').eq('id', recipeId).eq('workspace_id', workspaceId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Receita não encontrada neste espaço.')
  return data
}

export function buildRecipeCommitHandlers(supabase: Db, workspaceId: string, userId: string | null, origin: RecipeOrigin) {
  return {
    save_recipe: async (payload: { recipe: unknown }) => {
      const normalized = normalizeRecipeInput(payload?.recipe)
      if (normalized.errors.length) throw new Error(normalized.errors.join(' '))
      const { data, error } = await supabase.rpc('upsert_recipe_complete', {
        p_workspace_id: workspaceId,
        p_recipe: toRpcRecipe(normalized.recipe, origin),
        p_created_by: userId,
      })
      if (error) throw new Error(`Não consegui salvar a receita: ${error.message}`)
      return `Receita "${normalized.recipe.title}" salva na Cozinha. ${recipeUrl(data.id)}`
    },

    // deno-lint-ignore no-explicit-any
    update_recipe: async (payload: { recipe_id: string; title: string; changes: Record<string, any> }) => {
      await assertRecipeInWorkspace(supabase, workspaceId, payload.recipe_id)
      const { error } = await supabase.rpc('upsert_recipe_complete', {
        p_workspace_id: workspaceId,
        p_recipe: { id: payload.recipe_id, ...payload.changes },
        p_created_by: userId,
      })
      if (error) throw new Error(`Não consegui atualizar a receita: ${error.message}`)
      return `Receita "${payload.changes?.title ?? payload.title}" atualizada. ${recipeUrl(payload.recipe_id)}`
    },

    log_recipe_cooked: async (payload: { recipe_id: string; title: string; rating: number | null; cooked_at: string | null }) => {
      await assertRecipeInWorkspace(supabase, workspaceId, payload.recipe_id)
      const { data, error } = await supabase.rpc('log_recipe_cooked', {
        p_recipe_id: payload.recipe_id,
        p_rating: payload.rating,
        p_cooked_at: payload.cooked_at,
        p_user_id: userId,
      })
      if (error) throw new Error(`Não consegui registrar: ${error.message}`)
      return `Anotado: "${payload.title}" já foi feita ${data.cooked_count}x${data.rating ? ` · nota ${data.rating}` : ''}.`
    },

    add_recipe_to_shopping: async (payload: { recipe_id: string; title: string; list_id: string | null; list_name: string; ingredient_ids: string[] | null; servings: number | null }) => {
      await assertRecipeInWorkspace(supabase, workspaceId, payload.recipe_id)
      let listId = payload.list_id
      if (listId) {
        const { data: list } = await supabase.from('shopping_lists').select('id').eq('id', listId).eq('workspace_id', workspaceId).maybeSingle()
        if (!list) throw new Error('Lista de compras não encontrada.')
      } else {
        const { data: id, error } = await supabase.rpc('shopping_create_list', { p_workspace_id: workspaceId, p_name: DEFAULT_LIST_NAME, p_created_by: userId })
        if (error) throw new Error(`Não consegui criar a lista: ${error.message}`)
        listId = id
      }
      const { data, error } = await supabase.rpc('add_recipe_to_shopping', {
        p_recipe_id: payload.recipe_id,
        p_list_id: listId,
        p_ingredient_ids: payload.ingredient_ids,
        p_servings: payload.servings,
        p_source: origin,
        p_created_by: userId,
      })
      if (error) throw new Error(`Não consegui mandar pra lista: ${error.message}`)
      const n = data?.count ?? 0
      return `${n} ${n === 1 ? 'ingrediente' : 'ingredientes'} de "${payload.title}" na lista "${payload.list_name}". ${SHOPPING_APP_URL}/${listId}`
    },

    delete_recipe: async (payload: { recipe_id: string; title: string }) => {
      const recipe = await assertRecipeInWorkspace(supabase, workspaceId, payload.recipe_id)
      const { error } = await supabase.from('recipes').delete().eq('id', recipe.id).eq('workspace_id', workspaceId)
      if (error) throw new Error(`Não consegui apagar a receita: ${error.message}`)
      if (recipe.photo_path) {
        // Melhor esforço: a receita já foi; foto órfã não bloqueia.
        try {
          await supabase.storage.from('recipe-photos').remove([recipe.photo_path])
        } catch (err) {
          console.error('[recipes] foto não removida:', err instanceof Error ? err.message : err)
        }
      }
      return `Receita "${recipe.title}" apagada.`
    },
  }
}
