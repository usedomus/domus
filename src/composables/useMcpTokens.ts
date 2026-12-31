import { supabase, supabaseUrl } from '@/lib/supabase';

// Tokens do servidor MCP (Configurações › Integrações). Tabela mcp_tokens e
// RPCs create_mcp_token / set_mcp_token_access / revoke_mcp_token — migrations
// 20260928010000 e 20261230210000.
// O token em texto só existe na resposta de createMcpToken.

export interface McpToken {
  id: string;
  name: string;
  token_prefix: string;
  can_write: boolean;
  use_count: number;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface CreatedMcpToken {
  id: string;
  token: string;
  token_prefix: string;
}

export const MCP_TOKEN_PLACEHOLDER = '<SEU_TOKEN>';

export const mcpServerUrl = () => `${supabaseUrl}/functions/v1/mcp`;

export async function listMcpTokens(workspaceId: string): Promise<McpToken[]> {
  const { data, error } = await supabase
    .from('mcp_tokens')
    .select('id, name, token_prefix, can_write, use_count, created_at, last_used_at, revoked_at')
    .eq('workspace_id', workspaceId)
    .order('revoked_at', { ascending: true, nullsFirst: true })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as McpToken[];
}

export async function createMcpToken(workspaceId: string, name: string, canWrite: boolean): Promise<CreatedMcpToken> {
  const { data, error } = await supabase.rpc('create_mcp_token', {
    p_workspace_id: workspaceId, p_name: name.trim(), p_can_write: canWrite,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.token) throw new Error('Não foi possível criar o token.');
  return row as CreatedMcpToken;
}

// false = o servidor não achou token ativo desse usuário (ex.: revogado em outra aba).
export async function setMcpTokenAccess(tokenId: string, canWrite: boolean): Promise<void> {
  const { data, error } = await supabase.rpc('set_mcp_token_access', { p_token_id: tokenId, p_can_write: canWrite });
  if (error) throw error;
  if (!data) throw new Error('Esse token não está mais ativo.');
}

export async function revokeMcpToken(tokenId: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_mcp_token', { p_token_id: tokenId });
  if (error) throw error;
}

export type McpClient = 'claude-code' | 'claude-desktop' | 'other';

export const MCP_CLIENTS: { value: McpClient; label: string }[] = [
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'claude-desktop', label: 'Claude Desktop' },
  { value: 'other', label: 'n8n e outros' },
];

// Configuração pronta pra colar em cada cliente. Claude Desktop não fala HTTP
// com header direto: usa o proxy mcp-remote (o token vai por env pra não
// quebrar no espaço do "Bearer …").
export function mcpClientSnippet(client: McpClient, url: string, token: string): string {
  if (client === 'claude-code') {
    return `claude mcp add --transport http domus \\\n  ${url} \\\n  --header "Authorization: Bearer ${token}"`;
  }
  if (client === 'claude-desktop') {
    return JSON.stringify({
      mcpServers: {
        domus: {
          command: 'npx',
          args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${DOMUS_TOKEN}'],
          env: { DOMUS_TOKEN: `Bearer ${token}` },
        },
      },
    }, null, 2);
  }
  return `Endpoint:    ${url}\nTransporte:  HTTP Streamable\nHeader:      Authorization\nValor:       Bearer ${token}`;
}

export const MCP_CLIENT_HINT: Record<McpClient, string> = {
  'claude-code': 'Rode no terminal. Com --scope user vale em todos os projetos. Depois, /mcp no Claude Code mostra o Domus conectado.',
  'claude-desktop': 'Cole em claude_desktop_config.json (Configurações › Desenvolvedor › Editar configuração) e reinicie o Claude Desktop. Precisa do Node instalado.',
  other: 'No n8n: nó "MCP Client Tool", transporte HTTP Streamable, autenticação por header. Vale pra qualquer cliente MCP por HTTP.',
};

// "há 3 min", "há 2 dias" — último uso do token.
export function relativeTime(iso: string | null, now = new Date()): string {
  if (!iso) return 'nunca usado';
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'agora há pouco';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
  return new Date(iso).toLocaleDateString('pt-BR');
}
