// Eventos do calendário: tipos e expansão das repetições dentro de um período.
// A repetição é calculada aqui (não grava uma linha por ocorrência). Mensal e
// anual partem sempre da data original, limitadas ao último dia do mês (31/01
// → 28/02 → 31/03), mesma regra das recorrências financeiras.
import { toDayKey } from '@/utils/dateRange';

export type EventRepeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface CalendarRow {
  id: string;
  name: string;
  color: string;
  source: 'local' | 'google';
  sort_order: number;
  /** Agendas do Google: conta de origem e se sincroniza/aparece. */
  google_account_id: string | null;
  enabled: boolean;
  /** Google: papel na agenda (owner/writer/reader) e se o Domus escreve nela. */
  access_role?: string | null;
  write_enabled?: boolean;
  /** "Novo evento" e o Cato caem aqui quando ninguém escolhe agenda. */
  is_default: boolean;
}

export interface GoogleAccountRow {
  id: string;
  google_email: string;
  connected_by: string | null;
  status: 'active' | 'error';
  last_error: string | null;
  last_synced_at: string | null;
  /** Autorizou editar eventos (contas antigas precisam reconectar). */
  can_write?: boolean;
}

export interface CalendarEventRow {
  id: string;
  calendar_id: string;
  title: string;
  starts_on: string;
  /** Último dia de evento de vários dias (Google). */
  ends_on?: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  notes: string | null;
  repeat: EventRepeat;
  repeat_until: string | null;
  reminder_minutes: number | null;
  transaction_id: string | null;
  external_id?: string | null;
  external_url?: string | null;
  /** Instância de série do Google: id do evento principal. */
  external_recurring_id?: string | null;
  /** Série do Domus: dias que não aparecem (editados à parte ou excluídos). */
  excluded_days?: string[] | null;
  parent_event_id?: string | null;
}

export type EditScope = 'one' | 'forward' | 'all';

/** Pode escrever no Google por essa agenda? */
export const isGoogleWritable = (calendar: CalendarRow | null | undefined, account: GoogleAccountRow | null | undefined) =>
  !!calendar && calendar.source === 'google' && !!calendar.write_enabled && !!account?.can_write
  && ['owner', 'writer'].includes(calendar.access_role || '');

export interface EventOccurrence {
  key: string;
  day: string;
  event: CalendarEventRow;
}

export const REPEAT_OPTIONS: { value: EventRepeat; label: string }[] = [
  { value: 'none', label: 'Não repete' },
  { value: 'daily', label: 'Todo dia' },
  { value: 'weekly', label: 'Toda semana' },
  { value: 'monthly', label: 'Todo mês' },
  { value: 'yearly', label: 'Todo ano' },
];

/** Antecedência do lembrete (minutos); dia todo conta a partir das 9h. */
export const REMINDER_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'Sem lembrete' },
  { value: 0, label: 'Na hora' },
  { value: 10, label: '10 min antes' },
  { value: 30, label: '30 min antes' },
  { value: 60, label: '1 hora antes' },
  { value: 1440, label: '1 dia antes' },
];

const at = (key: string) => new Date(`${key}T12:00:00`);
const MAX_OCCURRENCES = 400;

/** k-ésima ocorrência (k = 0 é a data original). */
export const occurrenceDay = (start: string, repeat: EventRepeat, k: number): string => {
  const d = at(start);
  if (repeat === 'daily') d.setDate(d.getDate() + k);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7 * k);
  else if (repeat === 'monthly' || repeat === 'yearly') {
    const months = repeat === 'monthly' ? k : 12 * k;
    const day = d.getDate();
    const target = new Date(d.getFullYear(), d.getMonth() + months, 1, 12);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, lastDay));
    return toDayKey(target);
  }
  return toDayKey(d);
};

/** Primeiro k cuja ocorrência pode cair em `from` (pula direto em séries longas). */
const firstIndexNear = (start: string, repeat: EventRepeat, from: string): number => {
  if (from <= start) return 0;
  const days = Math.floor((at(from).getTime() - at(start).getTime()) / 86_400_000);
  if (repeat === 'daily') return days;
  if (repeat === 'weekly') return Math.floor(days / 7);
  const months = (at(from).getFullYear() - at(start).getFullYear()) * 12 + at(from).getMonth() - at(start).getMonth();
  if (repeat === 'monthly') return Math.max(0, months - 1);
  return Math.max(0, Math.floor(months / 12) - 1);
};

/** Ocorrências dos eventos entre `from` e `to` (YYYY-MM-DD, inclusive), por dia e hora. */
export const expandOccurrences = (events: CalendarEventRow[], from: string, to: string): EventOccurrence[] => {
  const out: EventOccurrence[] = [];
  events.forEach((event) => {
    if (event.repeat === 'none') {
      // Vários dias (Google): aparece em cada dia do período.
      const last = event.ends_on && event.ends_on > event.starts_on ? event.ends_on : event.starts_on;
      for (let day = event.starts_on > from ? event.starts_on : from, n = 0; day <= last && day <= to && n < MAX_OCCURRENCES; n++) {
        out.push({ key: last === event.starts_on ? event.id : `${event.id}:${day}`, day, event });
        day = occurrenceDay(day, 'daily', 1);
      }
      return;
    }
    const until = event.repeat_until && event.repeat_until < to ? event.repeat_until : to;
    const excluded = new Set(event.excluded_days || []);
    for (let k = firstIndexNear(event.starts_on, event.repeat, from), n = 0; n < MAX_OCCURRENCES; k++, n++) {
      const day = occurrenceDay(event.starts_on, event.repeat, k);
      if (day > until) break;
      if (day >= from && !excluded.has(day)) out.push({ key: `${event.id}:${day}`, day, event });
    }
  });
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.event.start_time || '').localeCompare(b.event.start_time || ''));
};

/** "14:00 – 15:00", "14:00" ou "Dia todo". */
export const timeLabel = (event: Pick<CalendarEventRow, 'start_time' | 'end_time'>) => {
  if (!event.start_time) return 'Dia todo';
  const start = event.start_time.slice(0, 5);
  return event.end_time ? `${start} – ${event.end_time.slice(0, 5)}` : start;
};
