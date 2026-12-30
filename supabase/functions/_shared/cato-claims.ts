// Guarda contra resposta "falsa" do Cato: o modelo dizer que gravou algo
// (ou pedir confirmação) sem ter chamado a ferramenta que de fato faz isso.
// Caso real (Telegram, 01/12/2026, modelo reserva fraco): perguntou
// "Confirmo o lançamento?" em texto puro, sem propose_* (logo sem botões e
// sem pending_action), e no turno seguinte respondeu "Transação registrada"
// sem gravar nada.
//
// Escrita no Domus só acontece por:
//  - propose_* → resumo + botão Confirmar (quem grava é o commit handler);
//  - as poucas ferramentas que gravam direto (DIRECT_WRITE_TOOLS).
// Então afirmar que gravou, ou pedir confirmação, sem nenhuma delas no turno
// é resposta sem respaldo.

const DIRECT_WRITE_TOOLS = new Set(['add_shopping_items', 'check_shopping_items', 'save_memory', 'forget_memory'])

export const isWriteTool = (name: string): boolean => name.startsWith('propose_') || DIRECT_WRITE_TOOLS.has(name)

// 1ª pessoa do passado ("lancei", "registrei") — o Cato dizendo que ele fez.
const FIRST_PERSON_WRITE = /\b(registrei|lancei|lançei|anotei|cadastrei|criei|apaguei|exclu[íi]|removi|atualizei|alterei|editei|(?:des)?arquivei|agendei|transferi|paguei)\b/i
// Título de "feito" no começo de linha ("Transação registrada.", "✅ Despesa lançada")
// ou voz passiva explícita ("foi registrada", "lançada com sucesso").
// Espaços antes do título sem quebra de linha ([^\S\n]): o \n já é o início da linha.
const DONE_HEADLINE = /(?:^|\n)(?:[✅✔💸💰]|\uFE0F|[^\S\n])*(transa[çc][ãa]o|despesa|receita|lan[çc]amento|evento|categoria|tag|assinatura|or[çc]amento|transfer[êe]ncia|conta|cart[ãa]o)\s+(registrad|lan[çc]ad|criad|salv|apagad|exclu[íi]d|atualizad|cadastrad|(?:des)?arquivad)[ao]s?\b/iu
const PASSIVE_DONE = /\b(foi|foram)\s+(registrad|lan[çc]ad|criad|salv|apagad|exclu[íi]d|atualizad|cadastrad)[ao]s?\b|\b(registrad|lan[çc]ad|criad|salv|cadastrad)[ao]s?\s+com\s+sucesso\b/i

// Pedido de confirmação de uma ação que o Cato mesmo executaria.
const CONFIRM_ASK = /(\bconfirm[ao]s?\b|\bposso\s+(lan[çc]ar|registrar|criar|salvar|apagar|excluir|agendar|cadastrar|atualizar)\b|\b(quer|deseja)\s+que\s+eu\s+(lance|registre|crie|salve|apague|exclua|agende|cadastre|atualize)\b)[^?]*\?/i

export type UnbackedReply = 'claim' | 'ask' | null

export function detectUnbackedReply(
  text: string,
  ctx: { calledTools: string[]; hasPendingAction: boolean },
): UnbackedReply {
  if (!text) return null
  const backed = ctx.hasPendingAction || ctx.calledTools.some(isWriteTool)
  if (backed) return null
  if (FIRST_PERSON_WRITE.test(text) && !/\bregistrei os dados\b/i.test(text)) return 'claim'
  if (DONE_HEADLINE.test(text) || PASSIVE_DONE.test(text)) return 'claim'
  if (CONFIRM_ASK.test(text)) return 'ask'
  return null
}

// Mensagem que vai pro modelo numa rodada extra, pedindo pra corrigir.
export const unbackedNudge = (kind: Exclude<UnbackedReply, null>): string =>
  kind === 'claim'
    ? '[Aviso do sistema] Sua resposta diz que algo foi registrado/alterado, mas nenhuma ferramenta de escrita foi chamada neste turno — nada foi gravado. Nunca afirme que gravou algo sem a ferramenta. Se o usuário quer registrar/alterar algo, chame agora a propose_* correspondente (ela gera o botão Confirmar). Se faltar dado, pergunte só o dado que falta.'
    : '[Aviso do sistema] Você pediu confirmação em texto, mas não chamou nenhuma propose_* — sem ela o usuário não recebe o botão Confirmar e nada pode ser gravado. Chame agora a propose_* correspondente com os dados que você já tem. Se faltar dado, pergunte só o dado que falta.'

// Resposta segura quando, mesmo depois do aviso, o modelo insiste em dizer
// que gravou sem ter gravado.
export const UNBACKED_CLAIM_FALLBACK =
  '⚠️ Não consegui preparar esse registro desta vez — nada foi gravado. Pode me mandar o pedido de novo (com valor, data e conta/cartão)?'
