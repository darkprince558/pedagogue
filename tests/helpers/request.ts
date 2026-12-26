import { vi } from "vitest";

/** Signed-in user for the mocked `@/auth`; null means signed out. Set `state.enabled = false` for a server without Google sign-in. */
export const state = {
  enabled: true,
  user: null as { id: string; name: string | null; email: string | null; image: string | null } | null,
};
export const as = (id: string | null) => {
  state.user = id ? { id, name: id, email: `${id}@example.com`, image: null } : null;
};

export const authMock = () => ({
  get authEnabled() {
    return state.enabled;
  },
  currentUser: async () => (state.enabled ? state.user : null),
  signIn: vi.fn(),
});

export const headersMock = () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => new Headers(),
});

export const ORIGIN = "https://pedagogue.test";

let ip = 0;
/** Each request comes from its own address unless one is given, so burst limits don't leak between tests. */
export function req(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    ...init,
    headers: { host: "pedagogue.test", "x-forwarded-proto": "https", "x-forwarded-for": `198.18.${(++ip >> 8) & 255}.${ip & 255}`, ...init.headers },
  });
}

export const jsonReq = (path: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  req(path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });

export const formReq = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
  req(path, { method: "POST", body: new URLSearchParams(fields).toString(), headers: { "content-type": "application/x-www-form-urlencoded", ...headers } });
