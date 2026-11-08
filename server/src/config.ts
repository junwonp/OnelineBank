export class ConfigurationError extends Error {
  constructor(readonly field: 'PORT' | 'HOST') {
    super(`Invalid ${field} configuration`);
  }
}

export interface ServerConfig {
  readonly PORT: number;
  readonly HOST: string;
}

export function validateConfig(input: Record<string, unknown>): ServerConfig {
  const port = input['PORT'] ?? '3000';
  const host = input['HOST'] ?? '127.0.0.1';
  if (typeof port !== 'string' || !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new ConfigurationError('PORT');
  }
  // Stage 1 has no authentication; keep every supported bind loopback-only.
  if (typeof host !== 'string' || !['127.0.0.1', '::1', 'localhost'].includes(host)) {
    throw new ConfigurationError('HOST');
  }
  return { PORT: Number(port), HOST: host };
}
