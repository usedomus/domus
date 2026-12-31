// Client do Supabase falso para testes de composables (tests/unit/import_map.json
// troca '@/lib/supabase' por este arquivo). Cada consulta vira um registro em
// `queries`; a resposta vem do primeiro `respond` que devolver algo.
// Qualquer método encadeado (select, eq, in, gte, order, limit, upsert...) é
// aceito e registrado, então não é preciso listar cada um.
export type FakeQuery = {
  table: string
  ops: Array<[string, unknown[]]>
}

type Result = { data?: unknown; error?: unknown; count?: number }
type Responder = (q: FakeQuery) => Result | undefined

export const queries: FakeQuery[] = []
let responders: Responder[] = []

export function resetSupabase() {
  queries.length = 0
  responders = []
  authState.user = { id: 'user-1', email: 'teste@domus.dev' }
  authState.session = { user: authState.user, access_token: 'tok' }
  authListeners.length = 0
  channels.length = 0
}

export function respond(fn: Responder) {
  responders.push(fn)
}

export const has = (q: FakeQuery, op: string) => q.ops.some(([name]) => name === op)
export const argsOf = (q: FakeQuery, op: string) => q.ops.find(([name]) => name === op)?.[1] ?? []
export const findQuery = (table: string, op?: string) => queries.find((q) => q.table === table && (!op || has(q, op)))

function run(q: FakeQuery): Promise<{ data: unknown; error: unknown; count: number | null }> {
  queries.push(q)
  for (const r of responders) {
    const out = r(q)
    if (out) return Promise.resolve({ data: out.data ?? null, error: out.error ?? null, count: out.count ?? null })
  }
  return Promise.resolve({ data: null, error: null, count: null })
}

function builder(table: string): unknown {
  const q: FakeQuery = { table, ops: [] }
  const proxy: unknown = new Proxy({}, {
    get(_target, prop) {
      if (prop === 'then') {
        return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => run(q).then(resolve, reject)
      }
      if (typeof prop !== 'string') return undefined
      return (...args: unknown[]) => {
        q.ops.push([prop, args])
        return proxy
      }
    },
  })
  return proxy
}

// Auth falso: o teste troca authState.user/session e dispara eventos.
export const authState: { user: { id: string; email?: string } | null; session: unknown } = {
  user: { id: 'user-1', email: 'teste@domus.dev' },
  session: null,
}
const authListeners: Array<(event: string, session: unknown) => void> = []
export const emitAuth = (event: string, session: unknown) => authListeners.forEach((fn) => fn(event, session))

const authCall = (name: string, extra: () => Result) => (...args: unknown[]) =>
  run({ table: `auth:${name}`, ops: [[name, args]] }).then((r) => (r.data !== null || r.error !== null ? r : { ...r, ...extra() }))

// Realtime falso: guarda os canais e os handlers de postgres_changes.
export type FakeChannel = { name: string; handlers: Array<(payload: unknown) => void>; subscribed: boolean; removed: boolean }
export const channels: FakeChannel[] = []

export const supabase = {
  from: (table: string) => builder(table),
  rpc: (name: string, args?: unknown) => run({ table: `rpc:${name}`, ops: [['rpc', [args]]] }),
  functions: {
    invoke: (name: string, opts?: unknown) => run({ table: `fn:${name}`, ops: [['invoke', [opts]]] }),
  },
  storage: {
    from: (bucket: string) => ({
      createSignedUrl: (path: string, ttl: number) => run({ table: `storage:${bucket}`, ops: [['createSignedUrl', [path, ttl]]] }),
      createSignedUrls: (paths: string[], ttl: number) => run({ table: `storage:${bucket}`, ops: [['createSignedUrls', [paths, ttl]]] }),
      upload: (path: string, file: unknown, opts?: unknown) => run({ table: `storage:${bucket}`, ops: [['upload', [path, file, opts]]] }),
      remove: (paths: string[]) => run({ table: `storage:${bucket}`, ops: [['remove', [paths]]] }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://storage/${bucket}/${path}` } }),
    }),
  },
  auth: {
    getUser: authCall('getUser', () => ({ data: { user: authState.user } })),
    getSession: authCall('getSession', () => ({ data: { session: authState.session } })),
    signInWithPassword: authCall('signInWithPassword', () => ({ data: { user: authState.user, session: authState.session } })),
    signUp: authCall('signUp', () => ({ data: { user: authState.user } })),
    signInWithOAuth: authCall('signInWithOAuth', () => ({ data: {} })),
    signOut: authCall('signOut', () => ({ data: {} })),
    resetPasswordForEmail: authCall('resetPasswordForEmail', () => ({ data: {} })),
    updateUser: authCall('updateUser', () => ({ data: { user: authState.user } })),
    onAuthStateChange: (fn: (event: string, session: unknown) => void) => {
      authListeners.push(fn)
      return { data: { subscription: { unsubscribe: () => { authListeners.splice(authListeners.indexOf(fn), 1) } } } }
    },
  },
  channel: (name: string) => {
    const ch: FakeChannel = { name, handlers: [], subscribed: false, removed: false }
    channels.push(ch)
    const api = {
      on: (_type: string, _filter: unknown, handler: (payload: unknown) => void) => { ch.handlers.push(handler); return api },
      subscribe: (cb?: (status: string) => void) => { ch.subscribed = true; cb?.('SUBSCRIBED'); return api },
      unsubscribe: () => { ch.subscribed = false; return Promise.resolve('ok') },
      send: () => Promise.resolve('ok'),
      __fake: ch,
    }
    return api
  },
  removeChannel: (api: { __fake?: FakeChannel }) => {
    if (api?.__fake) api.__fake.removed = true
    return Promise.resolve('ok')
  },
}

export const supabaseUrl = 'https://teste.supabase.co'
