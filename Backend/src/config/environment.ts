export type ServerConfig = { host: string; port: number };

/** Called before opening a socket; do not print configuration values or secrets. */
export function readServerConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const rawPort = env.PORT ?? '3000';
  if (!/^\d+$/.test(rawPort) || Number(rawPort) < 1 || Number(rawPort) > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  const host = (env.HOST ?? '127.0.0.1').trim();
  if (!host) throw new Error('HOST must not be empty');
  const mode = env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(mode)) {
    throw new Error('NODE_ENV must be development, test or production');
  }
  return { host, port: Number(rawPort) };
}

/** Browser origins are explicit; native applications do not send a browser Origin. */
export function readCorsOrigins(env: NodeJS.ProcessEnv): string[] {
  const value = env.CORS_ORIGINS ?? 'http://localhost:8081,http://127.0.0.1:8081,http://localhost:8090,http://127.0.0.1:8090';
  if (!value.trim()) return [];
  return value.split(',').map((entry) => {
    const origin = entry.trim();
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
      throw new Error('CORS_ORIGINS must contain comma-separated HTTP origins');
    }
    return origin;
  });
}
