import type { MermaidConfig } from 'mermaid';
import { describe, expect, it } from 'vitest';
import {
  findUnsafeConfigPaths,
  safeConfigText,
  silentlySanitizeConfig,
  stripConfigPaths
} from './sanitize';

describe('findUnsafeConfigPaths', () => {
  it('should flag secure keys that differ from the mermaid default', () => {
    expect(findUnsafeConfigPaths({ securityLevel: 'loose' })).toEqual([['securityLevel']]);
  });

  it('should not flag secure keys equal to the mermaid default', () => {
    expect(findUnsafeConfigPaths({ securityLevel: 'strict' })).toEqual([]);
  });

  it('should flag options that loosen the sanitizer itself', () => {
    const config: MermaidConfig = {
      dompurifyConfig: { ADD_ATTR: ['onerror'] },
      flowchart: { htmlLabels: false }
    };
    expect(findUnsafeConfigPaths(config)).toEqual([['dompurifyConfig']]);
  });

  it('should flag prototype pollution keys', () => {
    const config = JSON.parse('{"__proto__": {"polluted": true}}') as MermaidConfig;
    expect(findUnsafeConfigPaths(config)).toEqual([['__proto__']]);
  });

  it('should flag nested string values containing XSS vectors', () => {
    const config = {
      themeVariables: { nodeBorder: '1px solid<script>alert(1)</script>' }
    } as MermaidConfig;
    expect(findUnsafeConfigPaths(config)).toEqual([['themeVariables', 'nodeBorder']]);
  });

  it('should return no paths for a harmless config', () => {
    expect(findUnsafeConfigPaths({ theme: 'forest' })).toEqual([]);
  });
});

describe('stripConfigPaths', () => {
  it('should delete the given paths in place', () => {
    const config = {
      securityLevel: 'loose',
      theme: 'dark',
      themeVariables: { nodeBorder: '<b>' }
    } as MermaidConfig;
    stripConfigPaths(config, [['securityLevel'], ['themeVariables', 'nodeBorder']]);
    expect(config).toEqual({ theme: 'dark', themeVariables: {} });
  });
});

describe('silentlySanitizeConfig', () => {
  it('should parse a JSON string and strip unsafe settings', () => {
    const result = silentlySanitizeConfig(
      JSON.stringify({ securityLevel: 'loose', theme: 'dark' })
    );
    expect(result).toEqual({ theme: 'dark' });
  });

  it('should accept a config object', () => {
    expect(silentlySanitizeConfig({ theme: 'forest' })).toEqual({ theme: 'forest' });
  });

  it('should return an empty config for invalid JSON', () => {
    expect(silentlySanitizeConfig('not json')).toEqual({});
  });

  it('should return an empty config for undefined', () => {
    expect(silentlySanitizeConfig(undefined)).toEqual({});
  });

  it('should return an empty config for JSON that is not an object', () => {
    expect(silentlySanitizeConfig('null')).toEqual({});
  });
});

describe('safeConfigText', () => {
  it('should leave harmless and invalid text exactly as written', () => {
    for (const text of ['{"theme":  "dark"}', '{ "theme": ', '', 'null'])
      expect(safeConfigText(text)).toBe(text);
  });

  it('should drop only the unsafe settings', () => {
    const text = safeConfigText(
      '{"securityLevel":"loose","theme":"dark","dompurifyConfig":{"ADD_ATTR":["onerror"]}}'
    );
    expect(JSON.parse(text)).toEqual({ theme: 'dark' });
  });
});
