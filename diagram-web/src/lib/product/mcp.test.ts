import { describe, expect, it } from 'vitest';
import { mcpClaudeCommand, mcpClientConfig, mcpEndpoint } from './mcp';

describe('MCP client setup', () => {
  it('uses the page origin unless the API is hosted elsewhere', () => {
    expect(mcpEndpoint(undefined, 'https://hub.example')).toBe('https://hub.example/api/mcp');
    expect(mcpEndpoint('', 'https://hub.example')).toBe('https://hub.example/api/mcp');
    expect(mcpEndpoint('https://api.example/', 'https://hub.example')).toBe(
      'https://api.example/api/mcp'
    );
  });

  it('puts the endpoint and token into each client format', () => {
    const endpoint = 'https://hub.example/api/mcp';
    expect(mcpClaudeCommand(endpoint, 'mhub_x')).toBe(
      'claude mcp add --transport http mermaid-hub https://hub.example/api/mcp --header "Authorization: Bearer mhub_x"'
    );
    expect(JSON.parse(mcpClientConfig(endpoint, 'mhub_x'))).toEqual({
      mcpServers: {
        'mermaid-hub': {
          headers: { Authorization: 'Bearer mhub_x' },
          type: 'http',
          url: endpoint
        }
      }
    });
  });
});
