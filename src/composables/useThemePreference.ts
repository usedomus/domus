// Tema claro/escuro do app. A escolha fica em profiles.theme (acompanha a
// pessoa entre aparelhos) e em localStorage, para o index.html aplicar a
// classe antes do Vue montar (sem piscar escuro ao abrir no tema claro).
// Dentro do app Android (WebView, html.embedded) o tema é sempre escuro nesta
// primeira versão: as barras nativas ainda não têm tema claro.
// As telas de acesso (login, cadastro, convite...) também são sempre escuras.
import { computed, onBeforeMount, onUnmounted, ref } from 'vue';
import { supabase } from '@/lib/supabase';
import { isEmbeddedNow } from '@/composables/useEmbedded';

export type ThemeName = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'domus.theme';
const THEME_COLORS: Record<ThemeName, string> = { dark: '#18181b', light: '#f9fafb' };

const readStored = (): ThemeName => {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
};

const embedded = typeof window !== 'undefined' ? isEmbeddedNow() : false;
const chosen = ref<ThemeName>(typeof window !== 'undefined' ? readStored() : 'dark');

// Contador: na troca entre duas telas de acesso, a nova pode montar antes de a antiga sair.
const forcedDark = ref(0);

/** Tema em uso (no Android e nas telas de acesso, sempre escuro). Reativo: use dentro de computed. */
export const currentTheme = computed<ThemeName>(() => (embedded || forcedDark.value > 0 ? 'dark' : chosen.value));
export const isDarkTheme = () => currentTheme.value === 'dark';

/** Mantém o tema escuro enquanto o componente estiver na tela, sem mexer na escolha salva. */
export function useForcedDarkTheme() {
  onBeforeMount(() => { forcedDark.value++; });
  onUnmounted(() => { forcedDark.value--; });
}

/** Aplica o tema no documento: classe .dark, color-scheme e theme-color. */
export function applyTheme() {
  if (typeof document === 'undefined') return;
  const theme = currentTheme.value;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', THEME_COLORS[theme]));
}

const setChosen = (theme: ThemeName) => {
  chosen.value = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (err) {
    console.warn('Não foi possível guardar o tema no navegador:', err);
  }
  applyTheme();
};

export function useThemePreference() {
  /** Carrega a escolha salva no perfil (chamado no login). */
  const loadTheme = async (userId: string) => {
    const { data, error } = await supabase.from('profiles').select('theme').eq('id', userId).single();
    if (error) {
      console.error('Erro ao carregar o tema:', error);
      return;
    }
    if (data?.theme === 'light' || data?.theme === 'dark') setChosen(data.theme);
  };

  /** Troca o tema e grava no perfil; desfaz se não conseguir gravar. */
  const toggleTheme = async (userId?: string | null) => {
    const previous = chosen.value;
    setChosen(previous === 'dark' ? 'light' : 'dark');
    if (!userId) return;
    const { error } = await supabase.from('profiles').update({ theme: chosen.value }).eq('id', userId);
    if (error) {
      console.error('Erro ao salvar o tema:', error);
      setChosen(previous);
    }
  };

  return { theme: currentTheme, isEmbedded: embedded, loadTheme, toggleTheme };
}
