const SERVER_NAME = 'mermaid-hub';

export const mcpEndpoint = (apiUrl: string | undefined, browserOrigin: string): string =>
  `${(apiUrl || browserOrigin).replace(/\/+$/, '')}/api/mcp`;

export const mcpClaudeCommand = (endpoint: string, token: string): string =>
  `claude mcp add --transport http ${SERVER_NAME} ${endpoint} --header "Authorization: Bearer ${token}"`;

export const mcpClientConfig = (endpoint: string, token: string): string =>
  JSON.stringify(
    {
      mcpServers: {
        [SERVER_NAME]: {
          headers: { Authorization: `Bearer ${token}` },
          type: 'http',
          url: endpoint
        }
      }
    },
    null,
    2
  );
