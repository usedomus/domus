import { computed, ref } from 'vue';
import { supabase } from '@/lib/supabase';
import { useAuth } from './useAuth';

// Avisos dispensados "até amanhã" (ex.: alerta de saldo negativo do Início).
// A fonte da verdade é profiles.dismissed_alerts, então vale em todos os
// dispositivos do usuário. O localStorage é só reserva: mostra o último estado
// conhecido se o banco estiver fora do ar (ou a coluna ainda não existir).
type AlertMap = Record<string, string>;

const alerts = ref<AlertMap>({});
const ready = ref(false);

const localKey = (userId: string) => `domus_dismissed_alerts_${userId}`;
const todayIso = () => new Date().toLocaleDateString('sv-SE');

const readLocal = (userId: string): AlertMap => {
  try {
    const raw = localStorage.getItem(localKey(userId));
    return raw ? (JSON.parse(raw) as AlertMap) : {};
  } catch {
    return {};
  }
};

const writeLocal = (userId: string, map: AlertMap) => {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(map));
  } catch {
    // sem storage: vale só até recarregar
  }
};

export function useDismissedAlerts() {
  const { user } = useAuth();

  /** Lê as dispensas do banco. `ready` vira true ao terminar (com sucesso ou não). */
  const load = async () => {
    const userId = user.value?.id;
    ready.value = false;
    if (!userId) {
      alerts.value = {};
      ready.value = true;
      return;
    }
    const { data, error } = await supabase.from('profiles').select('dismissed_alerts').eq('id', userId).single();
    if (error) {
      console.warn('Avisos dispensados indisponíveis no banco, usando o último estado local:', error.message);
      alerts.value = readLocal(userId);
    } else {
      alerts.value = (data?.dismissed_alerts as AlertMap | null) ?? {};
      writeLocal(userId, alerts.value);
    }
    ready.value = true;
  };

  const isDismissed = (key: string) => key in alerts.value;
  const isDismissedToday = (key: string) => alerts.value[key] === todayIso();

  /** Esconde o aviso pelo resto do dia, em todos os dispositivos. */
  const dismissForToday = async (key: string) => {
    const userId = user.value?.id;
    const day = todayIso();
    alerts.value = { ...alerts.value, [key]: day };
    if (!userId) return;
    writeLocal(userId, alerts.value);
    const { error } = await supabase.rpc('dismiss_profile_alert', { p_key: key, p_day: day });
    if (error) console.error('Erro ao salvar o aviso dispensado:', error);
  };

  return { ready: computed(() => ready.value), load, isDismissed, isDismissedToday, dismissForToday };
}
