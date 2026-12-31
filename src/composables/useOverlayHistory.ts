import { nextTick, onUnmounted, watch, type Ref } from 'vue';
import type { RouteLocationRaw, Router } from 'vue-router';

// Faz um overlay (modal, sheet, scanner) se comportar como uma "tela": ao abrir
// empilha uma entrada no histórico do navegador, então o botão/gesto de voltar
// (navegador, PWA ou Android via WebView) fecha o overlay do topo em vez de
// sair da página. Fechar pela UI desfaz a entrada que o overlay criou.
//
// Também avisa o shell nativo (Flutter, canal `DomusNative`) quando há
// overlay aberto, pra ele esconder header/bottom nav e deixar o overlay ocupar
// a tela toda.

type Entry = { id: number; close: () => void };

const stack: Entry[] = [];
let nextId = 1;
// Quantos popstate ainda são consequência de um history.back() nosso (fechar
// pela UI) e não de um "voltar" do usuário.
let ignorePops = 0;
let listening = false;
let lastNotified = false;

const STATE_KEY = '__domusOverlay';

// Último overlay a fechar e em que posição da pilha estava. Serve pra
// hasOverlayAbove(): o clique em "Cancelar" de um modal interno pode chegar ao
// Dialog de fora DEPOIS de o interno já ter saído da pilha.
const RECENT_CLOSE_MS = 350;
let recentlyClosed: { depth: number; at: number } | null = null;

// Navegação do vue-router em andamento. Várias telas controlam o modal pela
// rota (/credit-cards/new, /subscriptions/:id/edit...): fechar = router.push
// pra lista. Se desfazermos nossa entrada de histórico (history.back()) no
// meio disso, o back cai de volta na rota do modal e o watcher da tela o
// reabre. Por isso o back() espera a navegação terminar.
let navStartedAt = 0;
let navInFlight = 0;
// Teto de segurança: redirecionamentos não disparam afterEach e deixariam o
// contador preso pra sempre.
const NAV_MAX_MS = 1500;
const isNavigating = () => navInFlight > 0 && Date.now() - navStartedAt < NAV_MAX_MS;

/**
 * Liga o rastreio de navegações. Chamar uma vez, logo após criar o router.
 *
 * Marca a navegação no instante do router.push/replace, e não num guard
 * (beforeEach): os guards da aplicação rodam antes e podem esperar rede, e um
 * guard nosso só começaria depois deles — tarde demais pro adiamento do back().
 */
export function bindOverlayHistoryToRouter(router: Router) {
  const track = (method: 'push' | 'replace') => {
    const original = router[method].bind(router) as (to: RouteLocationRaw) => ReturnType<Router['push']>;
    (router as unknown as Record<string, unknown>)[method] = (to: RouteLocationRaw) => {
      navInFlight++;
      navStartedAt = Date.now();
      const done = () => {
        navInFlight = Math.max(0, navInFlight - 1);
      };
      const result = original(to);
      result.then(done, done);
      return result;
    };
  };
  track('push');
  track('replace');
}

function notifyNative() {
  const open = stack.length > 0;
  // Estado real exposto pra o shell nativo conferir quando o WebView dispara
  // onPageFinished (no Android isso também acontece em history.pushState, e
  // zerar o aviso às cegas escondia o modal da lógica do shell).
  (window as unknown as { __domusOverlayOpen?: boolean }).__domusOverlayOpen = open;
  if (open === lastNotified) return;
  lastNotified = open;
  try {
    const bridge = (window as unknown as { DomusNative?: { postMessage: (m: string) => void } }).DomusNative;
    bridge?.postMessage(JSON.stringify({ action: 'overlay', open }));
  } catch {
    // fora do app nativo não existe canal — ignora
  }
}

function onPopState(event: PopStateEvent) {
  if (ignorePops > 0) {
    ignorePops--;
    return;
  }
  // Em qual entrada de overlay o navegador caiu (undefined = antes de qualquer
  // overlay). Só fecha o que ficou ACIMA dela. Fechar "o de cima" a cada
  // popstate fechava também o modal de baixo quando vinha um popstate a mais
  // ou fora de ordem (ex.: depois de fechar um modal de dentro): ele cai na
  // entrada do modal de baixo, que continua válida e deve ficar aberto.
  const landedOn: number | undefined = event.state?.[STATE_KEY];
  let closed = false;
  while (stack.length > 0 && (landedOn === undefined || stack[stack.length - 1].id > landedOn)) {
    stack.pop()?.close();
    closed = true;
  }
  if (closed) notifyNative();
}

function ensureListener() {
  if (listening) return;
  window.addEventListener('popstate', onPopState);
  listening = true;
}

// Desfaz a entrada de histórico do overlay — mas só se ela ainda é a atual. Se
// o overlay fechou por causa de uma navegação (router.push), a entrada atual
// já é outra e voltar desfaria a navegação. Adiado um tick de macrotarefa para
// o router.push disparado junto com o fechamento já ter começado, e espera ele
// terminar antes de decidir.
const undoEntry = (id: number) => {
  const run = () => {
    if (isNavigating()) {
      setTimeout(run, 40);
      return;
    }
    if (history.state?.[STATE_KEY] === id) {
      ignorePops++;
      history.back();
    }
  };
  setTimeout(run, 0);
};

export function useOverlayHistory(isOpen: Ref<boolean>, close: () => void) {
  let entry: Entry | null = null;

  const attach = () => {
    if (entry) return;
    ensureListener();
    const mine: Entry = {
      id: nextId++,
      close: () => {
        entry = null;
        close();
        // Dono pode recusar o fechamento (ex: confirmação de descarte) — se
        // continuar aberto, recria a entrada pra "voltar" seguir funcionando.
        void nextTick(() => {
          if (isOpen.value && !entry) attach();
        });
      },
    };
    entry = mine;
    // Empilha e atualiza o estado ANTES do pushState: o onPageFinished que o
    // Android dispara por causa dele já encontra __domusOverlayOpen = true.
    stack.push(mine);
    notifyNative();
    try {
      // Preserva o state do vue-router (position/back/current) pra ele não
      // estranhar a entrada extra.
      history.pushState({ ...(history.state ?? {}), [STATE_KEY]: mine.id }, '');
    } catch {
      // history indisponível — overlay segue funcionando, só sem "voltar"
    }
  };

  const detach = () => {
    if (!entry) return;
    const mine = entry;
    entry = null;
    const idx = stack.indexOf(mine);
    if (idx === -1) return;
    const wasTop = idx === stack.length - 1;
    stack.splice(idx, 1);
    recentlyClosed = { depth: idx, at: Date.now() };
    if (wasTop) undoEntry(mine.id);
    notifyNative();
  };

  watch(isOpen, (open) => (open ? attach() : detach()), { immediate: true });
  onUnmounted(detach);

  // Há outro overlay aberto POR CIMA deste (ex.: "Parcelar ou repetir" dentro do
  // modal de transação)? Quem fecha por "clique fora" (Dialog do Headless UI)
  // deve ignorar o pedido: o clique foi no overlay de cima, não fora de tudo.
  const hasOverlayAbove = () => {
    if (!entry) return false;
    const index = stack.indexOf(entry);
    if (index === -1) return false;
    if (index < stack.length - 1) return true;
    // Acabou de fechar um overlay que estava acima deste (o clique que o fechou
    // ainda está sendo tratado por quem escuta "clique fora").
    return !!recentlyClosed && recentlyClosed.depth > index && Date.now() - recentlyClosed.at < RECENT_CLOSE_MS;
  };

  return { hasOverlayAbove };
}
