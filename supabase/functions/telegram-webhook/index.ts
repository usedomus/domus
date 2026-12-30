import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { buildSystemPrompt, buildToolDefinitions, buildStaticContext, buildToolExecutors, buildCommitHandlers, generateCatoResponseAI } from "../_shared/cato-core.ts"
import { commitHandlersForRole, executorsForRole, memberRole, toolsForRole } from "../_shared/cato-roles.ts"
import { loadConversationHistory, telegramHistorySince } from "../_shared/cato-history.ts"
import { isContinuation, labelSpeaker, withReplyContext } from "../_shared/telegram-context.ts"
import { ensureConversation } from "../_shared/telegram-conversation.ts"
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { parseCommand, COMMAND_HANDLERS, HELP_TEXT, escapeHtml } from "../_shared/telegram-commands.ts"
import { splitForTelegram } from "../_shared/telegram-digest.ts"
import { audioFormatFromMime, MAX_VOICE_SECONDS, transcribeAudio } from "../_shared/audio-transcription.ts"
import { claimTelegramUpdate, isAffirmative, isNegative } from "../_shared/telegram-updates.ts"
import decodeJpeg from "https://esm.sh/@jsquash/jpeg@1.4.0/decode"
import encodeWebp from "https://esm.sh/@jsquash/webp@1.4.0/encode"

// Recebe update do Telegram e conversa com o Cato pelo mesmo motor do chat
// web (_shared/cato-core.ts). Sem JWT de usuário — quem prova identidade é o
// vínculo chat_id -> workspace_id (channel_links), criado 1x via pareamento
// (ver channel-pairing/index.ts). Confirmação de ação (propose_*) e escolha
// múltipla (render_choices) usam botão inline nativo do Telegram — o estado
// (qual ação/quais opções) fica em channel_links.pending_action/
// pending_choices entre 1 mensagem e a próxima (Telegram é stateless por
// mensagem/callback, diferente do browser que guarda isso na memória do
// Vue). Texto puro "sim"/"não" continua funcionando como fallback.
//
// Segurança: X-Telegram-Bot-Api-Secret-Token comparado contra
// TELEGRAM_WEBHOOK_SECRET (mesmo padrão do embed-data — webhook não-JWT
// validado por secret compartilhado), configurado 1x no `setWebhook`.

// Quanto tempo o botão Confirmar/a escolha fica valendo. 5 min era pouco: no
// celular é comum responder 10-15 min depois (caso real: proposta 13:23,
// "pode lançar" 13:34 — já expirada).
const PENDING_TTL_MS = 30 * 60 * 1000

// Tempo máximo pra responder uma mensagem (IA + ferramentas), contado da
// chegada do update. A Edge Function no plano Free morre em 150s de relógio;
// sobra margem pra mandar a resposta. No plano pago (400s) dá pra subir via
// secret CATO_TELEGRAM_BUDGET_MS (ex: 360000).
const DEFAULT_BUDGET_MS = 130_000
const budgetMs = () => {
  const fromEnv = Number(Deno.env.get('CATO_TELEGRAM_BUDGET_MS'))
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_BUDGET_MS
}

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined

type InlineKeyboard = { inline_keyboard: { text: string; callback_data: string }[][] }

const CONFIRM_BUTTONS: InlineKeyboard = {
  inline_keyboard: [[{ text: '✅ Confirmar', callback_data: 'confirm' }, { text: '❌ Cancelar', callback_data: 'cancel' }]],
}

const choiceButtons = (options: { label: string; value: string }[]): InlineKeyboard => ({
  inline_keyboard: options.map((o, i) => [{ text: o.label, callback_data: `choice:${i}` }]),
})

const sendTelegramMessage = async (chatId: number | string, text: string, replyMarkup?: InlineKeyboard) => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN não configurado — não consigo responder.')
    return
  }
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup: replyMarkup }),
    })
  } catch (err) {
    console.error('Erro ao enviar mensagem pro Telegram:', err)
  }
}

// Some com o "carregando..." do botão clicado — Telegram exige essa chamada
// (mesmo vazia) ou o cliente mostra o spinner até dar timeout sozinho.
const answerCallbackQuery = async (callbackQueryId: string, text?: string) => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) return
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
    })
  } catch (err) {
    console.error('Erro ao responder callback query do Telegram:', err)
  }
}

// Remove os botões da mensagem original depois do clique — evita clique
// duplicado numa ação que já foi processada (o pending_action já foi
// limpo no banco a essa altura, um segundo clique cairia em "expirado").
const clearInlineKeyboard = async (chatId: number | string, messageId: number) => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) return
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/editMessageReplyMarkup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }),
    })
  } catch (err) {
    console.error('Erro ao remover botões da mensagem do Telegram:', err)
  }
}

// "Digitando..." — o Telegram some com o indicador sozinho depois de ~5s,
// então precisa reenviar em loop enquanto o Cato ainda tá processando (loop
// LLM com tool calling pode passar bem disso). startTyping() já dispara o
// primeiro envio na hora e retorna a função de parar (chamar no finally).
const startTyping = (chatId: number | string): (() => void) => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) return () => {}

  const ping = () => {
    fetch(`https://api.telegram.org/bot${botToken}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action: 'typing' }),
    }).catch((err) => console.error('Erro ao enviar "digitando..." pro Telegram:', err))
  }

  ping()
  const interval = setInterval(ping, 4000)
  return () => clearInterval(interval)
}

// O Cato (LLM) escreve em markdown leve (**negrito**, listas com "- ",
// [texto](url) pra fatura/links) mesmo quando o canal é Telegram — aqui
// convertemos pro HTML que o Telegram entende, em vez de deixar a sintaxe
// aparecer literalmente. Link markdown precisa virar <a href> ANTES do
// escapeHtml geral (senão a tag que a gente insere seria escapada de novo) —
// por isso extrai pra um placeholder primeiro, escapa o resto, e só no fim
// recoloca o <a> já pronto. Escapa ANTES de aplicar negrito/lista (o
// conteúdo do usuário pode ter "&"/"<"), então as tags que a gente insere
// depois não são tocadas.
const MD_LINK_REGEX = /\[([^\][]+)\]\((https?:\/\/[^\s)]+)\)/g
const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

const formatCatoReplyForTelegram = (text: string): string => {
  const links: string[] = []
  const withPlaceholders = text.replace(MD_LINK_REGEX, (_match, label, url) => {
    links.push(`<a href="${escapeAttr(url)}">${escapeHtml(label)}</a>`)
    // Marcador de link: caractere de uso privado (U+E000), que não aparece em texto comum.
    return `\uE000${links.length - 1}\uE000`
  })

  return escapeHtml(withPlaceholders)
    .trim()
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|\n)[-*]\s+/g, '$1• ')
    .replace(/\uE000(\d+)\uE000/g, (_match, i) => links[Number(i)])
}

const WELCOME_TEXT = '👋 <b>Oi! Ainda não encontrei seu vínculo.</b>\n\nAbra o Domus → Configurações → Telegram → Gerar código, e me manda <code>/start &lt;código&gt;</code> aqui (ou clica no link que a tela gera).'
const NOT_LINKED_TEXT = '🔒 <b>Esse chat ainda não está vinculado</b> a nenhuma casa do Domus.\n\nAbra o app → Configurações → Telegram → Gerar código, e me manda <code>/start &lt;código&gt;</code> aqui.'

// Card visual (emoji + título em negrito) pro resultado de uma ação
// confirmada — resultText já vem pronto do buildCommitHandlers (cato-core.ts,
// compartilhado com o chat web em texto puro), aqui só decoramos pro
// Telegram. Nunca usa dado bruto sem escapar: resultText pode conter nome de
// estabelecimento/categoria com "&"/"<" digitado pelo usuário.
const ACTION_CARD: Record<string, { emoji: string; title: string }> = {
  update_transaction: { emoji: '✏️', title: 'Transação atualizada' },
  delete_transaction: { emoji: '🗑️', title: 'Transação apagada' },
  create_account: { emoji: '🏦', title: 'Conta criada' },
  create_credit_card: { emoji: '💳', title: 'Cartão criado' },
  update_account: { emoji: '✏️', title: 'Conta atualizada' },
  update_credit_card: { emoji: '✏️', title: 'Cartão atualizado' },
  create_category: { emoji: '🏷️', title: 'Categoria criada' },
  rename_category: { emoji: '✏️', title: 'Categoria renomeada' },
  delete_category: { emoji: '🗑️', title: 'Categoria apagada' },
  create_tag: { emoji: '🔖', title: 'Tag criada' },
  rename_tag: { emoji: '✏️', title: 'Tag renomeada' },
  delete_tag: { emoji: '🗑️', title: 'Tag apagada' },
  create_subscription: { emoji: '🔁', title: 'Assinatura criada' },
  update_subscription: { emoji: '✏️', title: 'Assinatura atualizada' },
  delete_subscription: { emoji: '🗑️', title: 'Assinatura apagada' },
  estoque_consumption: { emoji: '📦', title: 'Baixa de estoque registrada' },
  estoque_entry: { emoji: '📦', title: 'Entrada de estoque registrada' },
}

const formatCommitCard = (action: string, payload: any, resultText: string): string => {
  const meta = action === 'create_transaction'
    ? (payload?.type === 'income' ? { emoji: '💰', title: 'Receita registrada' } : { emoji: '💸', title: 'Despesa registrada' })
    : ACTION_CARD[action] || { emoji: '✅', title: 'Feito' }
  return `${meta.emoji} <b>${meta.title}</b>\n\n${escapeHtml(resultText)}`
}

type ChannelLink = {
  id: string
  workspace_id: string
  user_id: string
  conversation_id: string | null
  pending_action: { action: string; summary: string; payload: any; telegramPhotoFileId?: string } | null
  pending_action_expires_at: string | null
  pending_choices: { options: { label: string; value: string }[] } | null
  pending_choices_expires_at: string | null
  chat_type?: string | null
  chat_title?: string | null
}

const clearPending = (supabase: any, linkId: string) =>
  supabase.from('channel_links').update({
    pending_action: null, pending_action_expires_at: null,
    pending_choices: null, pending_choices_expires_at: null,
  }).eq('id', linkId)

// Confirma (SIM / botão ✅) a ação pendente — chama o commit handler de
// verdade (grava no banco) e devolve o card já formatado pro Telegram.
// Compartilhado entre o fluxo de texto e o callback do botão.
const resolvePendingConfirm = async (supabase: any, link: ChannelLink, userText: string): Promise<string> => {
  const pending = link.pending_action as { action: string; payload: any; telegramPhotoFileId?: string }

  // Reivindica a pendência antes de gravar: só quem conseguir limpar ESTA
  // pendência (mesmo expires_at) executa. Dois cliques/"sim" quase juntos não
  // gravam duas vezes.
  const { data: claimed, error: claimError } = await supabase
    .from('channel_links')
    .update({ pending_action: null, pending_action_expires_at: null, pending_choices: null, pending_choices_expires_at: null })
    .eq('id', link.id)
    .eq('pending_action_expires_at', link.pending_action_expires_at)
    .select('id')
  if (claimError) {
    console.error('telegram-webhook: não consegui reivindicar a ação pendente:', claimError.message)
    return '⚠️ <b>Não consegui confirmar agora</b>\n\nNada foi gravado. Tenta de novo em instantes.'
  }
  if (!claimed?.length) {
    return '⚠️ Essa ação já foi processada (ou expirou) — nada novo foi gravado.'
  }

  const role = await memberRole(supabase, link.workspace_id, link.user_id)
  const commitHandlers = commitHandlersForRole(buildCommitHandlers(supabase, link.workspace_id, link.user_id), role ?? 'viewer')
  const handler = commitHandlers[pending.action] as ((payload: any) => Promise<string>) | undefined
  let resultText: string
  let cardText: string
  try {
    resultText = handler ? await handler(pending.payload || {}) : 'Ação desconhecida — não consegui confirmar.'
    cardText = handler ? formatCommitCard(pending.action, pending.payload, resultText) : `⚠️ ${escapeHtml(resultText)}`

    // Comprovante mandado por foto: anexa a mesma imagem (convertida pra
    // WebP) na transação recém-criada. O id vem raspado do link que o
    // próprio resultText carrega (.../<uuid> ou .../<uuid>?invoice=...) —
    // evita mudar o retorno dos outros 13 commit handlers só por causa
    // desse único caso.
    if (handler && pending.action === 'create_transaction' && pending.telegramPhotoFileId) {
      const txIdMatch = resultText.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\?|$)/i)
      if (txIdMatch) {
        try {
          await attachReceiptToTransaction(supabase, link.workspace_id, txIdMatch[1], pending.telegramPhotoFileId)
        } catch (attachErr: any) {
          console.error('Erro ao anexar comprovante na transação:', attachErr)
          cardText += `\n\n⚠️ Transação criada, mas não consegui anexar o comprovante: ${escapeHtml(attachErr.message || 'erro desconhecido')}`
        }
      }
    }
  } catch (err: any) {
    resultText = `Erro ao confirmar: ${err.message || 'erro desconhecido'}.`
    cardText = `⚠️ <b>Erro ao confirmar</b>\n\n${escapeHtml(err.message || 'erro desconhecido')}`
  }
  if (link.conversation_id) {
    await supabase.from('chat_messages').insert([
      { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: userText, is_user: true },
      { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: resultText, is_user: false },
    ])
  }
  return cardText
}

const resolvePendingCancel = async (supabase: any, link: ChannelLink): Promise<string> => {
  await clearPending(supabase, link.id)
  return '❌ Cancelado.'
}

// Baixa um arquivo do Telegram (foto ou documento) e devolve já em base64 —
// mesmo formato "data: URL" que chat/index.ts usa pro anexo do chat web
// (getFile pega o path, o endpoint /file/ devolve os bytes de verdade).
// Loop manual de byte pra string (em vez de spread) evita estourar o limite
// de argumentos do V8 em imagem grande — mesmo cuidado do chat/index.ts.
const downloadTelegramFile = async (fileId: string, mime: string): Promise<{ base64: string; bytes: Uint8Array; mime: string } | null> => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) return null
  try {
    const infoRes = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`)
    const info = await infoRes.json()
    const filePath = info?.result?.file_path
    if (!filePath) return null

    const fileRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`)
    if (!fileRes.ok) return null
    const buf = new Uint8Array(await fileRes.arrayBuffer())
    let binary = ''
    for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i])
    return { base64: btoa(binary), bytes: buf, mime }
  } catch (err) {
    console.error('Erro ao baixar arquivo do Telegram:', err)
    return null
  }
}

// Converte a foto (sempre JPEG no Telegram) pra WebP antes de anexar na
// transação — mesmo formato já aceito pelo upload manual de comprovante no
// app (TransactionModal.vue), só que menor. jSquash decodifica/codifica via
// WASM (busca o binário por rede no primeiro uso) — sem lib nativa de
// imagem disponível no runtime do Deno.
const convertJpegToWebp = async (jpegBytes: Uint8Array): Promise<Uint8Array> => {
  const buffer = jpegBytes.buffer.slice(jpegBytes.byteOffset, jpegBytes.byteOffset + jpegBytes.byteLength) as ArrayBuffer
  const imageData = await decodeJpeg(buffer)
  const webp = await encodeWebp(imageData, { quality: 80 })
  return new Uint8Array(webp)
}

// Sobe o comprovante convertido pro bucket "receipts" e vincula na
// transação — mesmo bucket/convenção de path do upload manual
// (`<workspace_id>/<transaction_id>/<nome>`), só que carimbado a partir da
// foto que o próprio usuário mandou pro Cato no Telegram.
const attachReceiptToTransaction = async (supabase: any, workspaceId: string, transactionId: string, photoFileId: string): Promise<void> => {
  const file = await downloadTelegramFile(photoFileId, 'image/jpeg')
  if (!file) throw new Error('Não consegui baixar a foto do Telegram de novo pra anexar.')
  const webpBytes = await convertJpegToWebp(file.bytes)
  const path = `${workspaceId}/${transactionId}/${crypto.randomUUID()}.webp`
  const { error: uploadError } = await supabase.storage.from('receipts').upload(path, webpBytes, { contentType: 'image/webp' })
  if (uploadError) throw new Error(uploadError.message)
  const { error: updateError } = await supabase.from('transactions').update({ receipt_url: path }).eq('id', transactionId)
  if (updateError) throw new Error(updateError.message)
}

// Turno normal do Cato: contexto + system prompt + generateCatoResponseAI +
// grava histórico + persiste pending_action/pending_choices pro próximo
// turno + manda a resposta (com botão de confirmar ou de escolha, quando
// aplicável). Usado tanto por mensagem de texto/foto quanto pelo clique num
// botão de "escolha" (que reenvia o value da opção como se fosse texto
// digitado).
const runCatoFlow = async (supabase: any, chatId: number | string, link: ChannelLink, userContent: any, savedText: string, deadline: number, photoFileId?: string) => {
  const stopTyping = startTyping(chatId)
  try {
    // Papel no espaço (Visualizador só consulta finanças). Quem saiu do espaço
    // não usa mais o Cato por aqui.
    const role = await memberRole(supabase, link.workspace_id, link.user_id)
    if (!role) {
      await sendTelegramMessage(chatId, 'Você não faz mais parte desse espaço no Domus. Peça um novo convite a quem administra.')
      return
    }
    const ai = await getWorkspaceAi(link.workspace_id)
    if (!ai.configured('chat')) {
      await sendTelegramMessage(chatId, '🤖 <b>IA não configurada</b>\n\nPeça pra quem administra configurar em Configurações → IA no app.')
      return
    }

    const { data: workspace } = await supabase
      .from('workspaces')
      .select('name, cato_mode, financial_goals')
      .eq('id', link.workspace_id)
      .single()

    const contextText = await buildStaticContext(supabase, link.workspace_id, workspace?.financial_goals ?? null)

    // Conversa única por chat: só as últimas mensagens das últimas horas
    // (ver _shared/cato-history.ts).
    const conversationHistory = link.conversation_id
      ? await loadConversationHistory(supabase, {
          conversationId: link.conversation_id,
          workspaceId: link.workspace_id,
          since: telegramHistorySince(),
        })
      : ''

    const systemPrompt = buildSystemPrompt(workspace?.cato_mode || 'standard', workspace?.name || 'Sua casa', contextText, conversationHistory, role)
    const tools = toolsForRole(buildToolDefinitions(), role)
    const toolExecutors = executorsForRole(buildToolExecutors(supabase, link.workspace_id, ai, { userId: link.user_id, channel: 'telegram' }), role)

    const { text: catoResponse, pendingAction, uiBlocks } = await generateCatoResponseAI(systemPrompt, userContent, tools, toolExecutors, ai, { deadline })
    const choicesBlock = uiBlocks?.find((b: any) => b?.type === 'choices' && Array.isArray(b.options) && b.options.length)

    if (link.conversation_id) {
      await supabase.from('chat_messages').insert([
        { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: savedText, is_user: true },
        { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: catoResponse, is_user: false, pending_action: pendingAction || null },
      ])
    }

    // Cada turno novo substitui qualquer pendência anterior — só um
    // pending_action OU pending_choices por vez faz sentido (o Cato ou
    // propõe uma ação, ou pergunta qual opção; nunca as duas coisas pro
    // mesmo turno na prática). Guarda o file_id da foto junto do
    // pending_action de criar transação — na hora de confirmar (mensagem
    // seguinte, invocação separada) é isso que permite baixar a foto nesse
    // exato comprovante de novo pra anexar.
    const pendingActionToStore = pendingAction && photoFileId && pendingAction.action === 'create_transaction'
      ? { ...pendingAction, telegramPhotoFileId: photoFileId }
      : pendingAction
    await supabase.from('channel_links').update({
      pending_action: pendingActionToStore || null,
      pending_action_expires_at: pendingAction ? new Date(Date.now() + PENDING_TTL_MS).toISOString() : null,
      pending_choices: pendingAction ? null : (choicesBlock ? { options: choicesBlock.options } : null),
      pending_choices_expires_at: !pendingAction && choicesBlock ? new Date(Date.now() + PENDING_TTL_MS).toISOString() : null,
    }).eq('id', link.id)

    let replyText = formatCatoReplyForTelegram(catoResponse)
    let replyMarkup: InlineKeyboard | undefined
    if (pendingAction) {
      replyText = `🧾 <b>Confirmar?</b>\n\n${replyText}`
      replyMarkup = CONFIRM_BUTTONS
    } else if (choicesBlock) {
      replyMarkup = choiceButtons(choicesBlock.options)
    }
    await sendTelegramMessage(chatId, replyText, replyMarkup)
  } catch (err) {
    // Processamento roda em segundo plano: sem isso o usuário ficaria sem
    // resposta nenhuma.
    console.error('telegram-webhook: erro no turno do Cato:', err)
    await sendTelegramMessage(chatId, '⚠️ Deu um erro aqui do meu lado — nada foi gravado. Tenta de novo?')
  } finally {
    stopTyping()
  }
}

// Processa um update já validado e deduplicado. Roda em segundo plano
// (EdgeRuntime.waitUntil): o Telegram recebe 200 na hora e não reenvia a
// mensagem enquanto a IA pensa.
const handleUpdate = async (supabase: any, update: any, deadline: number): Promise<void> => {
  // ---- clique em botão inline (confirmar/cancelar/escolha) ----
  const callbackQuery = update.callback_query
  if (callbackQuery) {
    const chatId: number | undefined = callbackQuery.message?.chat?.id
    const messageId: number | undefined = callbackQuery.message?.message_id
    const data: string = callbackQuery.data || ''
    if (!chatId) {
      await answerCallbackQuery(callbackQuery.id)
      return
    }

    const { data: linkRow } = await supabase
      .from('channel_links')
      .select('id, workspace_id, user_id, conversation_id, pending_action, pending_action_expires_at, pending_choices, pending_choices_expires_at')
      .eq('channel', 'telegram')
      .eq('external_id', String(chatId))
      .maybeSingle()

    await answerCallbackQuery(callbackQuery.id)
    if (messageId) await clearInlineKeyboard(chatId, messageId)

    if (!linkRow) {
      await sendTelegramMessage(chatId, NOT_LINKED_TEXT)
      return
    }
    const link = await ensureConversation<ChannelLink>(supabase, linkRow)

    if (data === 'confirm' || data === 'cancel') {
      const pendingStillValid = link.pending_action && link.pending_action_expires_at && new Date(link.pending_action_expires_at) > new Date()
      if (!pendingStillValid) {
        await sendTelegramMessage(chatId, '⚠️ Essa confirmação expirou — peça de novo.')
        return
      }
      const cardText = data === 'confirm'
        ? await resolvePendingConfirm(supabase, link, 'SIM')
        : await resolvePendingCancel(supabase, link)
      await sendTelegramMessage(chatId, cardText)
      return
    }

    const choiceMatch = data.match(/^choice:(\d+)$/)
    if (choiceMatch) {
      const choicesStillValid = link.pending_choices?.options?.length && link.pending_choices_expires_at && new Date(link.pending_choices_expires_at) > new Date()
      const option = choicesStillValid ? link.pending_choices!.options[Number(choiceMatch[1])] : null
      if (!option) {
        await sendTelegramMessage(chatId, '⚠️ Essas opções expiraram — pergunta de novo.')
        return
      }
      // Clique já consumiu o botão (removido acima) — limpa aqui mesmo,
      // independente do que o turno seguinte decidir persistir (ex: IA não
      // configurada faz o runCatoFlow voltar antes de chegar nisso).
      await supabase.from('channel_links').update({ pending_choices: null, pending_choices_expires_at: null }).eq('id', link.id)
      await runCatoFlow(supabase, chatId, link, option.value, option.value, deadline)
      return
    }

    return
  }

  // ---- mensagem normal ----
  const message = update.message
  const chatId: number | undefined = message?.chat?.id
  let text: string = (message?.text ?? '').trim()
  // Mensagem de voz (ou arquivo de áudio): transcrita depois de achar o
  // vínculo e tratada como se o texto tivesse sido digitado.
  const voice = !text ? (message?.voice ?? message?.audio ?? null) : null

  if (!chatId) {
    return
  }
  const externalId = String(chatId)

  // ---- grupo: só responde se a mensagem for endereçada ao Cato (comando,
  // @menção ou reply direto a uma mensagem do próprio bot) — em DM (chat
  // privado) continua respondendo a tudo, como sempre. Isso só faz
  // diferença com o Privacy Mode desligado no BotFather: com ele ligado
  // (padrão), o Telegram já nem entrega mensagem solta (sem "/") pro
  // webhook, então nada aqui muda; desligado, entrega tudo, e sem esse
  // filtro o Cato passaria a comentar cada mensagem do grupo.
  const chatType: string = message?.chat?.type || 'private'
  const isGroupChat = chatType === 'group' || chatType === 'supergroup'
  if (isGroupChat) {
    const botUsername = Deno.env.get('TELEGRAM_BOT_USERNAME')
    const botId = Number((Deno.env.get('TELEGRAM_BOT_TOKEN') || '').split(':')[0]) || null
    const repliedToBot = !!(botId && message?.reply_to_message?.from?.id === botId)
    const mentionsBot = (raw: string, entities: any[] | undefined): boolean =>
      !!botUsername && (entities || []).some((e: any) => e.type === 'mention' && raw.slice(e.offset, e.offset + e.length).toLowerCase() === `@${botUsername.toLowerCase()}`)
    const addressed = text.startsWith('/') || repliedToBot || mentionsBot(text, message?.entities) || mentionsBot(message?.caption || '', message?.caption_entities)
    if (!addressed) {
      // Janela de continuidade: quem acabou de ser atendido continua sendo, sem
      // repetir o @ (ver telegram-context.ts). Só consulta o banco se o remetente
      // é uma pessoa e a mensagem não foi dirigida ao bot.
      const sender = message?.from
      let continued = false
      if (sender?.id && !sender.is_bot) {
        const { data: marker } = await supabase
          .from('channel_links')
          .select('last_turn_telegram_user_id, last_turn_at')
          .eq('channel', 'telegram')
          .eq('external_id', externalId)
          .maybeSingle()
        continued = isContinuation(marker, sender.id)
      }
      if (!continued) {
        return
      }
    }
    // Tira o "@bot" do texto antes de processar — "@domus_cato_bot oi"
    // vira só "oi", tanto pro Cato quanto pro histórico em chat_messages.
    if (botUsername) {
      text = text.replace(new RegExp(`@${botUsername}\\b`, 'i'), '').trim()
    }
  }

  // ---- bloqueio explícito (nunca silencioso) de álbum/formato não suportado ----
  // Telegram não deixa "impedir" o usuário de anexar isso do lado do cliente
  // — o bloqueio só existe respondendo em vez de processar. Só foto é
  // aceita como comprovante — documento/PDF não (mesmo um PDF é recusado).
  if (message?.media_group_id) {
    await sendTelegramMessage(chatId, '🚫 Manda 1 comprovante por vez, por favor.')
    return
  }
  if (message?.document) {
    await sendTelegramMessage(chatId, '🚫 Só aceito <b>foto</b> de comprovante/nota — arquivo/documento (incluindo PDF) não é suportado.')
    return
  }
  if (!text && !voice && !message?.photo?.length && (message?.video || message?.sticker || message?.video_note || message?.animation || message?.location || message?.contact)) {
    await sendTelegramMessage(chatId, '🚫 Esse tipo de mensagem não é suportado — manda texto, áudio ou foto do comprovante.')
    return
  }

  const photo = message?.photo?.length ? message.photo[message.photo.length - 1] : null // último = maior resolução
  const hasMedia = !!photo

  if (!hasMedia && !text && !voice) {
    // Update sem texto nem mídia suportada (ex: mensagem só com emoji de
    // reação, edição de mensagem antiga etc) — silencioso mesmo.
    return
  }

  // ---- /start (pareamento) ----
  if (text === '/start' || text === '/start@') {
    await sendTelegramMessage(chatId, WELCOME_TEXT)
    return
  }

  const startMatch = text.match(/^\/start\s+(\d{6})$/)
  if (startMatch) {
    const code = startMatch[1]
    const { data: pairing } = await supabase
      .from('channel_pairing_codes')
      .select('id, workspace_id, user_id, expires_at, used_at')
      .eq('channel', 'telegram')
      .eq('code', code)
      .maybeSingle()

    if (!pairing || pairing.used_at || new Date(pairing.expires_at) < new Date()) {
      await sendTelegramMessage(chatId, '⚠️ <b>Código inválido ou expirado.</b>\nGere um novo em Configurações → Telegram no app.')
      return
    }

    const { data: conversation, error: convErr } = await supabase
      .from('chat_conversations')
      .insert({ workspace_id: pairing.workspace_id, title: 'Telegram' })
      .select('id')
      .single()
    if (convErr) throw convErr

    const from = message?.from
    const displayName = from?.username
      ? `@${from.username}`
      : [from?.first_name, from?.last_name].filter(Boolean).join(' ') || null

    const { error: linkErr } = await supabase.from('channel_links').upsert({
      workspace_id: pairing.workspace_id,
      user_id: pairing.user_id,
      channel: 'telegram',
      external_id: externalId,
      conversation_id: conversation.id,
      display_name: displayName,
      chat_type: chatType,
      chat_title: message?.chat?.title ?? null,
    }, { onConflict: 'channel,external_id' })
    if (linkErr) throw linkErr

    await supabase.from('channel_pairing_codes').update({ used_at: new Date().toISOString() }).eq('id', pairing.id)

    await sendTelegramMessage(chatId, `✅ <b>Vinculado!</b> Pode falar comigo por aqui.\n\n${HELP_TEXT}`)
    return
  }

  // ---- resolve vínculo ----
  const { data: linkRow } = await supabase
    .from('channel_links')
    .select('id, workspace_id, user_id, conversation_id, pending_action, pending_action_expires_at, pending_choices, pending_choices_expires_at, chat_type, chat_title')
    .eq('channel', 'telegram')
    .eq('external_id', externalId)
    .maybeSingle()

  if (!linkRow) {
    await sendTelegramMessage(chatId, NOT_LINKED_TEXT)
    return
  }
  const link = await ensureConversation<ChannelLink>(supabase, linkRow)

  // Mantém tipo/título do chat em dia (vínculos antigos nascem sem isso; grupo pode ser renomeado).
  const chatTitle: string | null = message?.chat?.title ?? null
  if (link.chat_type !== chatType || (link.chat_title ?? null) !== chatTitle) {
    const { error: infoError } = await supabase
      .from('channel_links')
      .update({ chat_type: chatType, chat_title: chatTitle })
      .eq('id', link.id)
    if (infoError) console.error('telegram-webhook: não consegui atualizar dados do chat:', infoError.message)
  }

  // Grupo: marca quem está sendo atendido agora. Renova a janela de continuidade
  // a cada atendimento (mensagem dirigida ao Cato ou continuação).
  if (isGroupChat && message?.from?.id && !message.from.is_bot) {
    const { error: turnError } = await supabase
      .from('channel_links')
      .update({ last_turn_telegram_user_id: message.from.id, last_turn_at: new Date().toISOString() })
      .eq('id', link.id)
    if (turnError) console.error('telegram-webhook: não consegui marcar o último atendimento:', turnError.message)
  }

  // ---- áudio → texto (até MAX_VOICE_SECONDS) ----
  if (voice) {
    const seconds = Number(voice.duration) || 0
    if (seconds > MAX_VOICE_SECONDS) {
      await sendTelegramMessage(chatId, `🎙️ Áudio de ${seconds}s — mande até ${MAX_VOICE_SECONDS} segundos, por favor.`)
      return
    }
    const mime = voice.mime_type || 'audio/ogg'
    const format = audioFormatFromMime(mime)
    if (!format) {
      await sendTelegramMessage(chatId, '🚫 Formato de áudio não suportado — grave uma mensagem de voz pelo próprio Telegram.')
      return
    }
    const stopTyping = startTyping(chatId)
    try {
      const file = await downloadTelegramFile(voice.file_id, mime)
      if (!file) {
        await sendTelegramMessage(chatId, '⚠️ Não consegui baixar o áudio. Tenta mandar de novo?')
        return
      }
      const transcription = await transcribeAudio(link.workspace_id, file.base64, format)
      if (!transcription.ok) {
        const reply = {
          not_configured: '⚠️ Pra entender áudio, cadastre a chave do OpenRouter em Configurações › Inteligência Artificial.',
          empty: '🎙️ Não consegui entender nada no áudio — tenta de novo falando mais perto, ou manda por texto.',
          failed: '⚠️ Não consegui transcrever o áudio agora. Tenta de novo ou manda por texto.',
        }[transcription.reason]
        await sendTelegramMessage(chatId, reply)
        return
      }
      text = transcription.text
      await sendTelegramMessage(chatId, `🎙️ <i>${escapeHtml(text)}</i>`)
    } finally {
      stopTyping()
    }
  }

  // ---- comandos fixos (sem IA, sem OpenRouter) — só faz sentido pra texto ----
  if (!hasMedia) {
    const parsedCommand = parseCommand(text)
    if (parsedCommand && COMMAND_HANDLERS[parsedCommand.command]) {
      let resultText: string
      try {
        resultText = await COMMAND_HANDLERS[parsedCommand.command]({ supabase, workspaceId: link.workspace_id, argsText: parsedCommand.argsText })
      } catch (err: any) {
        resultText = `⚠️ Erro ao executar comando: ${escapeHtml(err.message || 'erro desconhecido')}.`
      }
      if (link.conversation_id) {
        await supabase.from('chat_messages').insert([
          { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: text, is_user: true },
          { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: resultText, is_user: false },
        ])
      }
      // O Telegram recusa mensagem > 4096 caracteres (o /resumo da agenda do mês passa fácil).
      for (const chunk of splitForTelegram(resultText)) await sendTelegramMessage(chatId, chunk)
      return
    }
  }

  // ---- confirmação/escolha pendente por texto — fallback de quem digitar
  // "sim"/"não" ou o texto exato de uma opção em vez de clicar no botão ----
  if (!hasMedia) {
    const pendingStillValid = link.pending_action && link.pending_action_expires_at && new Date(link.pending_action_expires_at) > new Date()
    if (pendingStillValid && isAffirmative(text)) {
      await sendTelegramMessage(chatId, await resolvePendingConfirm(supabase, link, text))
      return
    }
    if (pendingStillValid && isNegative(text)) {
      await sendTelegramMessage(chatId, await resolvePendingCancel(supabase, link))
      return
    }
  }

  // ---- fluxo normal do Cato ----
  // Foto de comprovante/nota — baixa do Telegram e monta o mesmo conteúdo
  // multimodal que o chat web já manda pro modelo (vision), em vez do
  // texto puro. Nunca grava o base64 em chat_messages, só um placeholder.
  // No grupo, prefixa quem falou (senão todo mundo vira "Usuário" no histórico) e,
  // se a pessoa respondeu a uma mensagem, anexa o texto citado ("sim", "esse"...).
  const botIdForContext = Number((Deno.env.get('TELEGRAM_BOT_TOKEN') || '').split(':')[0]) || null
  const contextual = (raw: string) => withReplyContext(labelSpeaker(raw, isGroupChat, message?.from), message?.reply_to_message, botIdForContext)

  let userContent: any = contextual(text)
  let savedText = contextual(text)
  if (hasMedia) {
    const file = await downloadTelegramFile(photo.file_id, 'image/jpeg')
    if (!file) {
      await sendTelegramMessage(chatId, '⚠️ Não consegui processar essa foto — manda de novo ou descreve a compra em texto.')
      return
    }
    const caption = (message.caption || '').trim() || 'Registre essa transação a partir do comprovante/nota em anexo.'
    userContent = [{ type: 'text', text: contextual(caption) }, { type: 'image_url', image_url: { url: `data:${file.mime};base64,${file.base64}` } }]
    savedText = labelSpeaker('[Usuário enviou uma foto de comprovante/nota]', isGroupChat, message?.from)
  }

  await runCatoFlow(supabase, chatId, link, userContent, savedText, deadline, hasMedia ? photo.file_id : undefined)
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok')
  }

  try {
    const expectedSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET')
    const incomingSecret = req.headers.get('X-Telegram-Bot-Api-Secret-Token')
    if (!expectedSecret || incomingSecret !== expectedSecret) {
      return new Response('Unauthorized', { status: 401 })
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const update = await req.json().catch(() => ({}))

    // Reenvio do Telegram (mesmo update_id) — já foi ou está sendo processado.
    if (!(await claimTelegramUpdate(supabase, update?.update_id))) {
      console.warn(`telegram-webhook: update ${update?.update_id} repetido, ignorado.`)
      return new Response('ok')
    }

    const deadline = Date.now() + budgetMs()
    const work = handleUpdate(supabase, update, deadline).catch((err) => console.error('Erro em telegram-webhook (processamento):', err))
    if (typeof EdgeRuntime !== 'undefined') {
      EdgeRuntime.waitUntil(work)
    } else {
      await work
    }
    return new Response('ok')
  } catch (err) {
    console.error('Erro em telegram-webhook:', err)
    // Telegram reenvia o update se a resposta não for 200 — melhor engolir o
    // erro aqui (já logado) do que entrar num loop de retry infinito.
    return new Response('ok')
  }
})
