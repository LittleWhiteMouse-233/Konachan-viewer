import { ProxyAgent, fetch as undiciFetch } from 'undici';

// In-memory proxy state — mutable at runtime via API
let proxyEnabled = false;
let proxyUrl = 'http://127.0.0.1:7890';
let proxyAgent: ProxyAgent | null = null;

function getAgent(): ProxyAgent | null {
  if (!proxyEnabled) return null;
  if (!proxyAgent || proxyAgent.toString() !== proxyUrl) {
    proxyAgent = new ProxyAgent({
      uri: proxyUrl,
      keepAliveTimeout: 10_000,
      keepAliveMaxTimeout: 10_000,
    });
  }
  return proxyAgent;
}

export function getProxyConfig() {
  return { enabled: proxyEnabled, url: proxyUrl };
}

export function setProxyConfig(enabled: boolean, url: string) {
  proxyEnabled = enabled;
  proxyUrl = url;
  proxyAgent = null; // recycled on next request
  console.log(`[proxy] Config updated: enabled=${enabled}, url=${url}`);
}

/**
 * fetch that routes through the proxy when enabled.
 * Localhost requests always bypass the proxy.
 */
export async function proxyFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

  // Don't proxy localhost requests
  if (url.includes('localhost') || url.includes('127.0.0.1') || url.includes('::1')) {
    return globalThis.fetch(input, init) as unknown as Response;
  }

  const agent = getAgent();
  if (!agent) {
    return globalThis.fetch(input, init) as unknown as Response;
  }

  return undiciFetch(input as any, {
    ...init,
    dispatcher: agent,
  } as any) as unknown as Response;
}
