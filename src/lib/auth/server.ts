import { createNeonAuth, NeonAuth } from "@neon/auth/next/server";

let cachedAuth: NeonAuth | null = null;

export function getNeonAuth(): NeonAuth {
  if (!cachedAuth) {
    cachedAuth = createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL!,
      cookies: {
        secret: process.env.NEON_AUTH_COOKIE_SECRET!,
      },
    });
  }
  return cachedAuth;
}

export const auth: NeonAuth = new Proxy({} as NeonAuth, {
  get(_target, prop) {
    const instance = getNeonAuth();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
