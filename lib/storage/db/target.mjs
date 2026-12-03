// Which database a process uses. Plain JavaScript, so that the migration
// script (scripts/migrate.mjs) runs it with Node alone and picks exactly the
// database the app picks.
//
// Only VERCEL_ENV chooses a remote database:
// - "production" reads APPLICATION_TRACKER_TURSO_DATABASE_URL and
//   APPLICATION_TRACKER_TURSO_AUTH_TOKEN.
// - "preview" reads APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_DATABASE_URL and
//   APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_AUTH_TOKEN. It never falls back
//   to the production variables.
// A missing variable there is an error. Anything else (local runs, tests, CI)
// uses a local file and ignores the remote variables even when they are set.

export const REMOTE_VARIABLES = {
  production: {
    url: "APPLICATION_TRACKER_TURSO_DATABASE_URL",
    authToken: "APPLICATION_TRACKER_TURSO_AUTH_TOKEN",
  },
  preview: {
    url: "APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_DATABASE_URL",
    authToken: "APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_AUTH_TOKEN",
  },
};

// The local database file, relative to the working directory. Tests and the
// end-to-end run point it elsewhere.
export const LOCAL_FILE_VARIABLE = "LOCAL_DATABASE_FILE";
export const DEFAULT_LOCAL_FILE = "local.db";

export class DatabaseConfigError extends Error {
  name = "DatabaseConfigError";
}

/**
 * Which database this environment uses, without reading any secret.
 * @param {Record<string, string | undefined>} env
 * @returns {"production" | "preview" | "local"}
 */
export function databaseEnvironment(env) {
  const vercelEnv = env.VERCEL_ENV;
  return vercelEnv === "production" || vercelEnv === "preview"
    ? vercelEnv
    : "local";
}

/**
 * @typedef {{ environment: "local"; url: string; file: string }} LocalTarget
 * @typedef {{ environment: "production" | "preview"; url: string; authToken: string }} RemoteTarget
 * @typedef {LocalTarget | RemoteTarget} DatabaseTarget
 */

/**
 * The database to connect to. Throws DatabaseConfigError, naming the missing
 * variable but never a value, when a remote database is not configured.
 * @param {Record<string, string | undefined>} env
 * @returns {DatabaseTarget}
 */
export function databaseTarget(env) {
  const environment = databaseEnvironment(env);
  if (environment === "local") {
    const file = env[LOCAL_FILE_VARIABLE] || DEFAULT_LOCAL_FILE;
    // A file path only: a URL here could reach a remote database.
    if (/^[a-z][a-z0-9+.-]*:/i.test(file)) {
      throw new DatabaseConfigError(
        `${LOCAL_FILE_VARIABLE} must be a file path, not a URL.`,
      );
    }
    return { environment, file, url: `file:${file}` };
  }

  const names = REMOTE_VARIABLES[environment];
  const missing = [names.url, names.authToken].filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new DatabaseConfigError(
      `VERCEL_ENV is ${environment}, but ${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not set.`,
    );
  }
  const url = /** @type {string} */ (env[names.url]);
  if (!/^(libsql|https):\/\//.test(url)) {
    throw new DatabaseConfigError(
      `${names.url} must start with libsql:// or https://.`,
    );
  }
  return {
    environment,
    url,
    authToken: /** @type {string} */ (env[names.authToken]),
  };
}
