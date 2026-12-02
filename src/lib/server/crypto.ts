import { SignJWT, jwtVerify } from "jose";

const DEFAULT_SESSION_SECRET = "stok-komputer-dev-session-secret-min-32-chars";
const DEFAULT_ENCRYPTION_SECRET = "stok-komputer-dev-encrypt-secret-min-32-chars";

function getEnvValue(name: string, fallback: string, runtimeEnv?: Record<string, unknown>): string {
  const fromRuntime = runtimeEnv?.[name];
  if (typeof fromRuntime === "string" && fromRuntime.length > 0) {
    return fromRuntime;
  }
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (typeof fromProcess === "string" && fromProcess.length > 0) {
    return fromProcess;
  }
  return fallback;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getAesKey(secret: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptSecret(
  plaintext: string,
  runtimeEnv?: Record<string, unknown>
): Promise<string> {
  if (!plaintext) return "";
  const secret = getEnvValue("TOKEN_ENCRYPTION_KEY", DEFAULT_ENCRYPTION_SECRET, runtimeEnv);
  const key = await getAesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded)
  );
  return `${toBase64(iv)}.${toBase64(ciphertext)}`;
}

export async function decryptSecret(
  payload: string | null | undefined,
  runtimeEnv?: Record<string, unknown>
): Promise<string> {
  if (!payload || !payload.includes(".")) return "";
  const [ivB64, cipherB64] = payload.split(".");
  if (!ivB64 || !cipherB64) return "";
  const secret = getEnvValue("TOKEN_ENCRYPTION_KEY", DEFAULT_ENCRYPTION_SECRET, runtimeEnv);
  const key = await getAesKey(secret);
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(cipherB64);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    cipher as BufferSource
  );
  return new TextDecoder().decode(decrypted);
}

export interface SessionPayload {
  userId: string;
  googleSub: string;
  email: string;
  name: string;
}

export async function signSessionToken(
  payload: SessionPayload,
  runtimeEnv?: Record<string, unknown>
): Promise<string> {
  const secret = getEnvValue("SESSION_SECRET", DEFAULT_SESSION_SECRET, runtimeEnv);
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(key);
}

export async function verifySessionToken(
  token: string,
  runtimeEnv?: Record<string, unknown>
): Promise<SessionPayload | null> {
  try {
    const secret = getEnvValue("SESSION_SECRET", DEFAULT_SESSION_SECRET, runtimeEnv);
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    if (
      typeof payload.userId !== "string" ||
      typeof payload.googleSub !== "string" ||
      typeof payload.email !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      googleSub: payload.googleSub,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : payload.email,
    };
  } catch {
    return null;
  }
}
