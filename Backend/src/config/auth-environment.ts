export interface AuthConfig { devEnabled: boolean; rateSecret: string; }
export function readAuthConfig(env: NodeJS.ProcessEnv): AuthConfig {
  if (env.AUTH_DEV_ENABLED !== undefined && !['true', 'false'].includes(env.AUTH_DEV_ENABLED)) throw new Error('AUTH_DEV_ENABLED must be true or false');
  const devEnabled = env.AUTH_DEV_ENABLED === 'true';
  if (devEnabled && env.NODE_ENV === 'production') throw new Error('Dev authentication is forbidden in production');
  const rateSecret = env.AUTH_RATE_LIMIT_SECRET ?? '';
  if (devEnabled && rateSecret.length < 32) throw new Error('AUTH_RATE_LIMIT_SECRET requires at least 32 characters');
  return { devEnabled, rateSecret };
}
