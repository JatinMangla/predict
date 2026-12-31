import { afterEach, describe, expect, it, vi } from "vitest";

// Capture the config instead of starting Auth.js
let config: {
  callbacks: {
    authorized: (a: unknown) => unknown;
    signIn: (a: unknown) => boolean;
  };
};
vi.mock("next-auth", () => ({
  default: (c: typeof config) => {
    config = c;
    return {};
  },
}));
vi.mock("next-auth/providers/google", () => ({ default: {} }));

async function load(env: string | undefined) {
  vi.resetModules();
  if (env === undefined) delete process.env.ALLOWED_EMAIL;
  else process.env.ALLOWED_EMAIL = env;
  return import("./auth");
}

const request = (pathname: string) => ({ nextUrl: { pathname } });
const saved = process.env.ALLOWED_EMAIL;
afterEach(() => {
  if (saved === undefined) delete process.env.ALLOWED_EMAIL;
  else process.env.ALLOWED_EMAIL = saved;
});

describe("allowlist", () => {
  for (const env of ["", "   ", undefined]) {
    it(`never allows a signed-out visitor when ALLOWED_EMAIL is ${JSON.stringify(env)}`, async () => {
      const { isAllowedEmail } = await load(env);
      expect(isAllowedEmail(undefined)).toBe(false);
      expect(isAllowedEmail("")).toBe(false);
      expect(config.callbacks.authorized({ auth: null, request: request("/") })).toBe(false);
      expect(config.callbacks.signIn({ user: { email: "" } })).toBe(false);
      expect(isAllowedEmail("jatinmangla123@gmail.com")).toBe(true);
    });
  }

  it("trims and ignores case", async () => {
    const { isAllowedEmail } = await load("  Me@Example.com \n");
    expect(isAllowedEmail("me@example.com")).toBe(true);
    expect(isAllowedEmail("other@example.com")).toBe(false);
  });

  it("answers signed-out API calls with 401 JSON, not a redirect", async () => {
    await load("me@example.com");
    const res = config.callbacks.authorized({ auth: null, request: request("/api/ask-ai") }) as Response;
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "signed-out" });
  });
});
