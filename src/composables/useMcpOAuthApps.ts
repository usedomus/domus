import { supabase } from '@/lib/supabase';

// Apps conectados ao MCP por OAuth (conector do claude.ai). O acesso em si é
// do Supabase Auth (grants do OAuth Server); o espaço de cada app fica em
// mcp_oauth_workspaces (migration 20261105144433_mcp_oauth_workspaces.sql).

export interface McpOAuthApp {
  client_id: string;
  client_name: string | null;
  workspace_id: string;
  workspace_name: string | null;
  can_write: boolean;
  use_count: number;
  created_at: string;
  last_used_at: string | null;
}

export async function listMcpOAuthApps(): Promise<McpOAuthApp[]> {
  const { data, error } = await supabase
    .from('mcp_oauth_workspaces')
    .select('client_id, client_name, workspace_id, can_write, use_count, created_at, last_used_at, workspace:workspaces(name)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  type Row = Omit<McpOAuthApp, 'workspace_name'> & { workspace: { name: string | null } | null };
  return ((data ?? []) as unknown as Row[]).map((row) => ({
    client_id: row.client_id,
    client_name: row.client_name ?? null,
    workspace_id: row.workspace_id,
    workspace_name: row.workspace?.name ?? null,
    can_write: row.can_write,
    use_count: Number(row.use_count) || 0,
    created_at: row.created_at,
    last_used_at: row.last_used_at ?? null,
  }));
}

export async function setMcpOAuthAccess(clientId: string, canWrite: boolean): Promise<void> {
  const { data, error } = await supabase.rpc('set_mcp_oauth_access', { p_client_id: clientId, p_can_write: canWrite });
  if (error) throw error;
  if (!data) throw new Error('Esse app não está mais conectado.');
}

// Revoga o acesso no Supabase Auth (tokens do app param de renovar) e esquece o
// espaço escolhido. Se o grant já não existir, segue e apaga a escolha mesmo assim.
export async function revokeMcpOAuthApp(clientId: string): Promise<void> {
  const { error: revokeError } = await supabase.auth.oauth.revokeGrant({ clientId });
  if (revokeError && !/not.?found/i.test(revokeError.message ?? '')) throw revokeError;
  const { error } = await supabase.rpc('forget_mcp_oauth_workspace', { p_client_id: clientId });
  if (error) throw error;
}
