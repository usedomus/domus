// Partes puras da integração com o Google Agenda (testáveis sem rede):
// assinatura do `state` do OAuth, conversão de evento do Google para
// calendar_events e escolha de cor da paleta do app.
import { stripTags, trimEndChars } from './text-utils.ts';

// calendarlist.readonly: lista de agendas; calendar.events: ler e escrever eventos.
export const GOOGLE_SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];
export const WRITE_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

// Papéis (docs/13): a agenda é livre pra todos, mas custo é finanças e a conta
// Google é de quem conectou.
export const EVENT_COST_DENIED = 'Seu papel neste espaço não permite lançar custo em evento.';
/** Pedido de evento conforme o papel; null = recusado (Visualizador com custo). */
export const eventBodyForRole = <T extends { cost?: unknown }>(body: T, role: string): (T & { keepCost?: boolean; deleteCost?: boolean }) | null => {
  if (role !== 'viewer') return body;
  return body.cost ? null : { ...body, keepCost: true, deleteCost: false };
};
export const canDisconnectAccount = (role: string, userId: string, connectedBy: string | null) =>
  connectedBy === userId || role === 'owner' || role === 'admin';

/** Recusas do Google que só uma nova conexão resolve: acesso revogado/vencido
 * ou credencial emitida para outro client OAuth (client trocado). */
export const needsReconnect = (error: unknown) => error === 'invalid_grant' || error === 'unauthorized_client';

export const LOCAL_TIME_ZONE = 'America/Sao_Paulo';
export const SYNC_PAST_DAYS = 30;
export const SYNC_FUTURE_DAYS = 180;

// Mesma paleta de src/utils/colors.ts (PRESET_COLORS).
export const PRESET_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6',
  '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#64748b',
];

// ─── state do OAuth (HMAC-SHA256) ───────────────────────────────────────────
export interface OAuthState {
  workspaceId: string;
  userId: string;
  returnTo: string;
  /** Epoch em segundos. */
  exp: number;
  nonce: string;
}

const encoder = new TextEncoder();

const base64url = (bytes: Uint8Array) =>
  trimEndChars(btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_'), '=');

const fromBase64url = (text: string) => {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

const hmac = async (secret: string, data: string) => {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(data)));
};

const timingSafeEqual = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
};

export const signState = async (state: OAuthState, secret: string) => {
  const payload = base64url(encoder.encode(JSON.stringify(state)));
  const signature = base64url(await hmac(secret, payload));
  return `${payload}.${signature}`;
};

/** Devolve o state se a assinatura confere e não expirou; senão null. */
export const verifyState = async (token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<OAuthState | null> => {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = await hmac(secret, payload);
  let given: Uint8Array;
  try {
    given = fromBase64url(signature);
  } catch {
    return null;
  }
  if (!timingSafeEqual(expected, given)) return null;
  try {
    const state = JSON.parse(new TextDecoder().decode(fromBase64url(payload))) as OAuthState;
    if (!state.workspaceId || !state.userId || typeof state.exp !== 'number' || state.exp < nowSeconds) return null;
    return state;
  } catch {
    return null;
  }
};

/** Só caminhos internos do app ("/calendar?x=1"), nunca URL de fora. */
export const safeReturnPath = (value: unknown) => {
  const text = typeof value === 'string' ? value : '';
  return text.startsWith('/') && !text.startsWith('//') && !text.includes('\\') ? text : '/calendar';
};

// ─── Datas ──────────────────────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0');

/** Dia e hora locais (fuso do app) de um instante ISO com offset. */
export const localParts = (iso: string, timeZone = LOCAL_TIME_ZONE) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
};

export const addDaysKey = (key: string, days: number) => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export const syncWindow = (now = new Date()) => {
  const today = localParts(now.toISOString()).day;
  const from = addDaysKey(today, -SYNC_PAST_DAYS);
  const to = addDaysKey(today, SYNC_FUTURE_DAYS);
  return { from, to, timeMin: `${from}T00:00:00-03:00`, timeMax: `${to}T23:59:59-03:00` };
};

// ─── Evento do Google → calendar_events ─────────────────────────────────────
export interface GoogleEvent {
  id: string;
  etag?: string;
  recurringEventId?: string;
  recurrence?: string[];
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
}

export interface MappedEvent {
  external_id: string;
  title: string;
  starts_on: string;
  ends_on: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  notes: string | null;
  external_url: string | null;
  external_etag: string | null;
  external_recurring_id: string | null;
}

const clip = (text: string | undefined, max: number) => {
  const value = stripTags(text || '', ' ').replace(/\s+/g, ' ').trim();
  return value ? value.slice(0, max) : null;
};

/** null = cancelado ou sem data (não grava). */
export const mapGoogleEvent = (event: GoogleEvent, timeZone = LOCAL_TIME_ZONE): MappedEvent | null => {
  if (!event?.id || event.status === 'cancelled' || !event.start) return null;
  const base = {
    external_id: event.id,
    title: clip(event.summary, 120) || '(sem título)',
    location: clip(event.location, 200),
    notes: clip(event.description, 1000),
    external_url: event.htmlLink || null,
    external_etag: event.etag || null,
    external_recurring_id: event.recurringEventId || null,
  };

  // Dia todo: end.date é exclusivo (evento de 1 dia termina no dia seguinte).
  if (event.start.date) {
    const lastDay = event.end?.date ? addDaysKey(event.end.date, -1) : event.start.date;
    return { ...base, starts_on: event.start.date, ends_on: lastDay > event.start.date ? lastDay : null, start_time: null, end_time: null };
  }

  if (!event.start.dateTime) return null;
  const start = localParts(event.start.dateTime, timeZone);
  const end = event.end?.dateTime ? localParts(event.end.dateTime, timeZone) : null;
  // Termina no mesmo dia: guarda hora de fim. Atravessa a meia-noite: marca os dias.
  const sameDay = end && end.day === start.day;
  return {
    ...base,
    starts_on: start.day,
    ends_on: end && end.day > start.day ? end.day : null,
    start_time: start.time,
    end_time: sameDay && end!.time > start.time ? end!.time : null,
  };
};

// ─── Cor ────────────────────────────────────────────────────────────────────
const rgb = (hex: string) => {
  const clean = hex.replace('#', '');
  return [0, 2, 4].map((i) => Number.parseInt(clean.slice(i, i + 2), 16));
};

/** Cor da paleta do app mais perto da cor da agenda no Google. */
export const nearestPresetColor = (hex: string | undefined | null) => {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return PRESET_COLORS[7];
  const [r, g, b] = rgb(hex);
  let best = PRESET_COLORS[0];
  let bestDistance = Infinity;
  PRESET_COLORS.forEach((color) => {
    const [pr, pg, pb] = rgb(color);
    const distance = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = color;
    }
  });
  return best;
};

// ─── Evento do Domus → corpo do Google ──────────────────────────────────────
export type EventRepeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface DomusEventInput {
  title: string;
  starts_on: string;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  notes: string | null;
  repeat: EventRepeat;
  repeat_until: string | null;
}

const RRULE_FREQ: Record<Exclude<EventRepeat, 'none'>, string> = {
  daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY',
};

const addMinutes = (time: string, minutes: number) => {
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + minutes;
  return { dayOffset: Math.floor(total / 1440), time: `${pad(Math.floor((total % 1440) / 60))}:${pad(total % 60)}` };
};

/** Corpo de events.insert/patch. Hora local de Brasília; sem fim = 1 hora. */
export const toGoogleEvent = (input: DomusEventInput, timeZone = LOCAL_TIME_ZONE) => {
  const body: Record<string, unknown> = {
    summary: input.title,
    location: input.location || '',
    description: input.notes || '',
  };
  if (input.start_time) {
    const start = input.start_time.slice(0, 5);
    const end = input.end_time ? { dayOffset: 0, time: input.end_time.slice(0, 5) } : addMinutes(start, 60);
    body.start = { dateTime: `${input.starts_on}T${start}:00`, timeZone };
    body.end = { dateTime: `${addDaysKey(input.starts_on, end.dayOffset)}T${end.time}:00`, timeZone };
  } else {
    body.start = { date: input.starts_on };
    body.end = { date: addDaysKey(input.starts_on, 1) };
  }
  if (input.repeat !== 'none') {
    const rule = [`FREQ=${RRULE_FREQ[input.repeat]}`];
    if (input.repeat_until) {
      const until = input.repeat_until.replace(/-/g, '');
      // Dia todo: UNTIL é data; com hora: fim do dia em UTC (cobre o fuso -3).
      rule.push(`UNTIL=${input.start_time ? `${addDaysKey(input.repeat_until, 1).replace(/-/g, '')}T025959Z` : until}`);
    }
    body.recurrence = [`RRULE:${rule.join(';')}`];
  }
  return body;
};
