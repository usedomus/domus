// Agendas e eventos do Domus (Calendário, etapa 2). Evento e despesa ligada
// são salvos juntos pelas RPCs save_calendar_event/delete_calendar_event.
import { ref } from 'vue';
import { supabase } from '@/lib/supabase';
import type { CalendarEventRow, CalendarRow, EditScope, EventRepeat, GoogleAccountRow } from '@/utils/calendarEvents';
import { DEFAULT_LAYER_COLORS, type TimelineLayer } from '@/composables/useFinanceTimeline';

export interface EventCostInput {
  amount: number;
  account_id?: string | null;
  credit_card_id?: string | null;
  category_id?: string | null;
}

export interface EventInput {
  id?: string | null;
  calendar_id: string;
  title: string;
  starts_on: string;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  notes: string | null;
  repeat: EventRepeat;
  repeat_until: string | null;
  reminder_minutes: number | null;
  cost: EventCostInput | null;
  /** Série: 'one' só esta, 'forward' esta e as próximas, 'all' todas. */
  scope?: EditScope;
  /** Dia da ocorrência editada (série). */
  occurrence_day?: string | null;
}

const EVENT_FIELDS = 'id, calendar_id, title, starts_on, ends_on, start_time, end_time, location, notes, repeat, repeat_until, reminder_minutes, transaction_id, external_id, external_url, external_recurring_id, excluded_days, parent_event_id';

/** Chama a edge function google-calendar (start/sync/disconnect). */
const googleCalendar = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke('google-calendar', { body });
  if (error) {
    // Mensagem da function vem no corpo da resposta de erro (JSON ou texto).
    const response = (error as any)?.context as Response | undefined;
    let detail = '';
    try {
      detail = (await response?.text()) || '';
      detail = JSON.parse(detail)?.error ?? detail;
    } catch {
      // corpo não é JSON: fica o texto lido acima
    }
    if (response?.status === 404) detail = 'Função do Google Agenda não encontrada no servidor.';
    throw new Error(detail || error.message);
  }
  return data;
};

export function useCalendarEvents() {
  const calendars = ref<CalendarRow[]>([]);
  const googleAccounts = ref<GoogleAccountRow[]>([]);
  const events = ref<CalendarEventRow[]>([]);
  const loading = ref(false);
  // Cor das camadas do Financeiro (conta/cartão/fatura) — compartilhada no
  // workspace (tabela workspace_calendar_prefs), não mais por navegador.
  const layerColors = ref<Record<TimelineLayer, string>>({ ...DEFAULT_LAYER_COLORS });

  const loadCalendars = async (workspaceId: string) => {
    const { data, error } = await supabase
      .from('calendars')
      .select('id, name, color, source, sort_order, google_account_id, enabled, access_role, write_enabled, is_default')
      .eq('workspace_id', workspaceId)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw error;
    calendars.value = (data || []) as CalendarRow[];
    const { data: accounts, error: accountsError } = await supabase
      .from('google_calendar_accounts')
      .select('id, google_email, connected_by, status, last_error, last_synced_at, can_write')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: true });
    if (accountsError) throw accountsError;
    googleAccounts.value = (accounts || []) as GoogleAccountRow[];
  };

  /** Eventos que podem ter ocorrência entre `from` e `to` (os que repetem vêm todos os ainda ativos). */
  const loadEvents = async (workspaceId: string, from: string, to: string) => {
    loading.value = true;
    try {
      const [single, repeating] = await Promise.all([
        // Sem repetição: começa até o fim do período e termina (ends_on, ou o
        // próprio dia) depois do início.
        supabase.from('calendar_events').select(EVENT_FIELDS).eq('workspace_id', workspaceId)
          .eq('repeat', 'none').lte('starts_on', to)
          .or(`ends_on.gte.${from},and(ends_on.is.null,starts_on.gte.${from})`),
        supabase.from('calendar_events').select(EVENT_FIELDS).eq('workspace_id', workspaceId)
          .neq('repeat', 'none').lte('starts_on', to).or(`repeat_until.is.null,repeat_until.gte.${from}`),
      ]);
      if (single.error) throw single.error;
      if (repeating.error) throw repeating.error;
      events.value = [...(single.data || []), ...(repeating.data || [])] as CalendarEventRow[];
    } finally {
      loading.value = false;
    }
  };

  const saveEvent = async (workspaceId: string, input: EventInput) => {
    const { data, error } = await supabase.rpc('save_calendar_event', {
      p: { ...input, workspace_id: workspaceId },
    });
    if (error) throw error;
    return data as { event_id: string; transaction_id: string | null; cost_locked: boolean };
  };

  const deleteEvent = async (eventId: string, deleteCost: boolean, scope: EditScope = 'all', occurrenceDay: string | null = null) => {
    const { data, error } = await supabase.rpc('delete_calendar_event', {
      p_event_id: eventId, p_delete_cost: deleteCost, p_scope: scope, p_occurrence_day: occurrenceDay,
    });
    if (error) throw error;
    return data as { deleted_cost: boolean; kept_cost: boolean };
  };

  const saveCalendar = async (workspaceId: string, calendar: { id?: string; name: string; color: string }) => {
    const payload = { name: calendar.name.trim(), color: calendar.color };
    const query = calendar.id
      ? supabase.from('calendars').update(payload).eq('id', calendar.id)
      : supabase.from('calendars').insert({ ...payload, workspace_id: workspaceId, sort_order: calendars.value.length });
    const { error } = await query;
    if (error) throw error;
    await loadCalendars(workspaceId);
  };

  /** Apaga a agenda e os eventos dela (as despesas ligadas ficam). */
  const deleteCalendar = async (workspaceId: string, calendarId: string) => {
    const { error } = await supabase.from('calendars').delete().eq('id', calendarId);
    if (error) throw error;
    await loadCalendars(workspaceId);
  };

  /** Liga/desliga uma agenda do Google (a próxima sincronização traz ou apaga os eventos). */
  const setCalendarEnabled = async (calendarId: string, enabled: boolean) => {
    const { error } = await supabase.from('calendars').update({ enabled }).eq('id', calendarId);
    if (error) throw error;
    calendars.value = calendars.value.map((c) => (c.id === calendarId ? { ...c, enabled } : c));
  };

  /** "Ler e escrever" numa agenda do Google. */
  const setCalendarWritable = async (calendarId: string, writable: boolean) => {
    const { error } = await supabase.from('calendars').update({ write_enabled: writable }).eq('id', calendarId);
    if (error) throw error;
    calendars.value = calendars.value.map((c) => (c.id === calendarId ? { ...c, write_enabled: writable } : c));
  };

  /** Marca a agenda padrão do workspace ("Novo evento"/Cato caem nela). */
  const setDefaultCalendar = async (calendarId: string) => {
    const { error } = await supabase.rpc('set_default_calendar', { p_calendar_id: calendarId });
    if (error) throw error;
    calendars.value = calendars.value.map((c) => ({ ...c, is_default: c.id === calendarId }));
  };

  const loadLayerColors = async (workspaceId: string) => {
    const { data, error } = await supabase.from('workspace_calendar_prefs').select('layer_colors').eq('workspace_id', workspaceId).maybeSingle();
    if (error) throw error;
    layerColors.value = { ...DEFAULT_LAYER_COLORS, ...(data?.layer_colors || {}) };
  };

  const saveLayerColors = async (workspaceId: string, colors: Record<TimelineLayer, string>) => {
    layerColors.value = colors;
    const { error } = await supabase.from('workspace_calendar_prefs')
      .upsert({ workspace_id: workspaceId, layer_colors: colors, updated_at: new Date().toISOString() });
    if (error) throw error;
  };

  /** Cria/edita evento numa agenda do Google (a function grava lá e ressincroniza). */
  const saveGoogleEvent = async (workspaceId: string, input: EventInput & { eventId?: string | null }) => {
    const { cost, calendar_id, scope, eventId, ...event } = input;
    return (await googleCalendar({
      action: 'event-save', workspaceId, calendarId: calendar_id, eventId: eventId || null, scope: scope || 'all',
      event: {
        title: event.title, starts_on: event.starts_on, start_time: event.start_time, end_time: event.end_time,
        location: event.location, notes: event.notes, repeat: event.repeat, repeat_until: event.repeat_until,
        reminder_minutes: event.reminder_minutes,
      },
      cost,
    })) as { eventId: string; cost: { transaction_id: string | null; cost_locked: boolean } | null };
  };

  const deleteGoogleEvent = async (workspaceId: string, eventId: string, scope: EditScope, deleteCost: boolean) =>
    (await googleCalendar({ action: 'event-delete', workspaceId, eventId, scope, deleteCost })) as { deleted_cost: boolean; kept_cost: boolean };

  /** Abre o consentimento do Google (qualquer conta, não só a do login). */
  const connectGoogle = async (workspaceId: string, returnTo = '/calendar') => {
    const data = await googleCalendar({ action: 'start', workspaceId, returnTo });
    if (!data?.url) throw new Error('Não foi possível iniciar a conexão com o Google.');
    window.location.assign(data.url);
  };

  const syncGoogle = async (workspaceId: string, accountId?: string) =>
    (await googleCalendar({ action: 'sync', workspaceId, accountId })) as { results: { accountId: string; ok: boolean; error?: string }[] };

  const disconnectGoogle = async (workspaceId: string, accountId: string) => {
    await googleCalendar({ action: 'disconnect', workspaceId, accountId });
    await loadCalendars(workspaceId);
  };

  return {
    calendars, googleAccounts, events, loading, layerColors,
    loadCalendars, loadEvents, saveEvent, deleteEvent, saveCalendar, deleteCalendar,
    setCalendarEnabled, setCalendarWritable, setDefaultCalendar, saveGoogleEvent, deleteGoogleEvent, connectGoogle, syncGoogle, disconnectGoogle,
    loadLayerColors, saveLayerColors,
  };
}
