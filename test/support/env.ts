/**
 * The parent environment as the `env` of a context: a context's `env` is
 * `Record<string, string>`, while `process.env` may hold `undefined` values.
 * Spawned processes never see an `undefined` variable, so dropping them changes nothing.
 */
export function processEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }
  return env;
}
