// Memória do Cato — fatos duradouros sobre a família que não cabem no resto do
// Domus ("somos vegetarianos", "a Ana faz aniversário em março", "prefere
// pagar à vista"). Sem vetor: a lista inteira (curta) vai no contexto do
// prompt e o próprio Cato grava/apaga com save_memory/forget_memory — sem
// chamada extra de IA por mensagem. O usuário vê e edita em
// Configurações › Memória do Cato (tabela memories, RLS por espaço).

export type MemorySource = 'cato' | 'mcp'

export const MEMORY_MAX_LENGTH = 500
// Contexto do prompt: as mais importantes primeiro, com teto pra não inchar.
export const MEMORY_CONTEXT_LIMIT = 60

export const MEMORY_PROMPT = `
    MEMÓRIA (save_memory / forget_memory): guarda fatos DURADOUROS sobre a
    família que ajudam em conversas futuras e que o Domus não registra em
    outro lugar — preferências ("não gosta de parcelar"), pessoas e datas
    ("a Ana faz aniversário em 12/03"), planos ("juntando pra trocar de carro
    em 2027"), hábitos. Grave quando o usuário pedir ("lembra que...") ou
    quando ele contar um fato assim de passagem; avise em meia frase que
    guardou. NÃO grave: dado que já está no sistema (saldo, lançamento,
    categoria, evento da agenda), coisa passageira ("hoje estou cansado"),
    nem o que já está na lista MEMÓRIAS do contexto. Uma frase curta e
    autossuficiente por memória, em terceira pessoa. Quando um fato mudar,
    apague o antigo com forget_memory e grave o novo. "Esquece que..." →
    forget_memory. Use as MEMÓRIAS do contexto pra personalizar respostas,
    sem recitá-las.
`

export const MEMORY_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'save_memory',
      description: 'Guarda um fato duradouro sobre a família/usuário pra lembrar nas próximas conversas (preferência, pessoa, data, plano). Grava na hora.',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: `Uma frase curta e autossuficiente, em terceira pessoa (até ${MEMORY_MAX_LENGTH} caracteres). Ex.: "A família é vegetariana."` },
          importance: { type: 'integer', minimum: 1, maximum: 5, description: '1 = detalhe, 5 = essencial. Padrão 3.' },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'forget_memory',
      description: 'Apaga uma memória guardada. Informe um trecho do texto dela (como aparece na lista de memórias guardadas). Se o trecho bater com mais de uma, devolve as opções pra escolher.',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Trecho do texto da memória a apagar.' },
        },
        required: ['search'],
      },
    },
  },
]

export function normalizeMemoryContent(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

export function clampImportance(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return 3
  return Math.min(5, Math.max(1, n))
}

// Escapa % e _ pro ilike tratar o trecho como texto literal.
export function likePattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

// deno-lint-ignore no-explicit-any
export function buildMemoryExecutors(supabase: any, workspaceId: string, opts: { userId?: string | null; source?: MemorySource } = {}) {
  return {
    save_memory: async (args: { content?: unknown; importance?: unknown }) => {
      const content = normalizeMemoryContent(args?.content)
      if (!content) return { error: 'Memória vazia — diga o fato a guardar.' }
      if (content.length > MEMORY_MAX_LENGTH) return { error: `Memória longa demais (máximo ${MEMORY_MAX_LENGTH} caracteres) — resuma numa frase.` }

      const { error } = await supabase.from('memories').insert({
        workspace_id: workspaceId,
        content,
        importance: clampImportance(args?.importance),
        source: opts.source ?? 'cato',
        created_by: opts.userId ?? null,
      })
      // 23505 = já existe memória com o mesmo texto no espaço.
      if (error?.code === '23505') return { saved: false, message: 'Essa memória já estava guardada.' }
      if (error) return { error: `Não consegui guardar a memória: ${error.message}` }
      return { saved: true, content }
    },

    forget_memory: async (args: { search?: unknown }) => {
      const search = normalizeMemoryContent(args?.search)
      if (!search) return { error: 'Diga qual memória apagar (um trecho do texto dela).' }

      const { data, error } = await supabase
        .from('memories')
        .select('id, content')
        .eq('workspace_id', workspaceId)
        .ilike('content', likePattern(search))
        .limit(6)
      if (error) return { error: `Não consegui buscar a memória: ${error.message}` }
      if (!data?.length) return { error: `Nenhuma memória com "${search}".` }
      if (data.length > 1) {
        return { error: `Mais de uma memória bate com "${search}" — seja mais específico. Opções: ${data.map((m: { content: string }) => `"${m.content}"`).join('; ')}` }
      }

      const { error: deleteError } = await supabase.from('memories').delete().eq('id', data[0].id).eq('workspace_id', workspaceId)
      if (deleteError) return { error: `Não consegui apagar a memória: ${deleteError.message}` }
      return { deleted: true, content: data[0].content }
    },
  }
}

// deno-lint-ignore no-explicit-any
export async function buildMemoryContext(supabase: any, workspaceId: string): Promise<string> {
  try {
    const { data, error } = await supabase
      .from('memories')
      .select('content, importance')
      .eq('workspace_id', workspaceId)
      .order('importance', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(MEMORY_CONTEXT_LIMIT)
    if (error) throw error
    if (!data?.length) return '\n### MEMÓRIAS: nenhuma guardada ainda.\n'
    return `\n### MEMÓRIAS (fatos que a família pediu pra lembrar):\n${data.map((m: { content: string }) => `- ${m.content}`).join('\n')}\n`
  } catch (err) {
    console.error('Erro ao carregar memórias (continuando sem elas):', err)
    return ''
  }
}
