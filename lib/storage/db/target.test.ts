import { describe, expect, it } from "vitest";
import {
  DatabaseConfigError,
  databaseEnvironment,
  databaseTarget,
} from "./target.mjs";

const production = {
  APPLICATION_TRACKER_TURSO_DATABASE_URL: "libsql://prod.example.turso.io",
  APPLICATION_TRACKER_TURSO_AUTH_TOKEN: "prod-token",
};
const preview = {
  APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_DATABASE_URL:
    "libsql://preview.example.turso.io",
  APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_AUTH_TOKEN: "preview-token",
};

describe("databaseTarget", () => {
  it("uses the production variables in production", () => {
    expect(
      databaseTarget({ VERCEL_ENV: "production", ...production, ...preview }),
    ).toEqual({
      environment: "production",
      url: "libsql://prod.example.turso.io",
      authToken: "prod-token",
    });
  });

  it("uses the preview variables in previews", () => {
    expect(
      databaseTarget({ VERCEL_ENV: "preview", ...production, ...preview }),
    ).toEqual({
      environment: "preview",
      url: "libsql://preview.example.turso.io",
      authToken: "preview-token",
    });
  });

  it("never falls back from preview to production", () => {
    expect(() =>
      databaseTarget({ VERCEL_ENV: "preview", ...production }),
    ).toThrow(DatabaseConfigError);
  });

  it.each([
    ["the URL", "APPLICATION_TRACKER_TURSO_DATABASE_URL"],
    ["the token", "APPLICATION_TRACKER_TURSO_AUTH_TOKEN"],
  ])("fails in production without %s, naming it but no secret", (_, name) => {
    const env: Record<string, string> = {
      VERCEL_ENV: "production",
      ...production,
      ...preview,
    };
    delete env[name];
    let message = "";
    try {
      databaseTarget(env);
    } catch (error) {
      expect(error).toBeInstanceOf(DatabaseConfigError);
      message = (error as Error).message;
    }
    expect(message).toContain(name);
    expect(message).not.toMatch(/prod-token|preview-token|turso\.io/);
  });

  it("refuses a remote URL that is not libsql or https", () => {
    expect(() =>
      databaseTarget({
        VERCEL_ENV: "production",
        ...production,
        APPLICATION_TRACKER_TURSO_DATABASE_URL: "file:prod.db",
      }),
    ).toThrow(DatabaseConfigError);
  });

  it.each([undefined, "", "development", "test", "Production"])(
    "uses the local file when VERCEL_ENV is %j, even with remote variables set",
    (vercelEnv) => {
      expect(
        databaseTarget({ VERCEL_ENV: vercelEnv, ...production, ...preview }),
      ).toEqual({ environment: "local", file: "local.db", url: "file:local.db" });
    },
  );

  it("takes another local file from LOCAL_DATABASE_FILE", () => {
    expect(databaseTarget({ LOCAL_DATABASE_FILE: "e2e.db" })).toMatchObject({
      url: "file:e2e.db",
    });
  });

  it.each(["libsql://x.turso.io", "https://x.turso.io", "file:other.db"])(
    "refuses a URL in LOCAL_DATABASE_FILE: %s",
    (file) => {
      expect(() => databaseTarget({ LOCAL_DATABASE_FILE: file })).toThrow(
        DatabaseConfigError,
      );
    },
  );
});

describe("databaseEnvironment", () => {
  it.each([
    ["production", "production"],
    ["preview", "preview"],
    ["development", "local"],
    [undefined, "local"],
  ])("maps VERCEL_ENV %j to %s", (vercelEnv, expected) => {
    expect(databaseEnvironment({ VERCEL_ENV: vercelEnv })).toBe(expected);
  });
});
