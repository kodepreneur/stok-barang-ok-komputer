import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { encryptSecret, SessionPayload } from "@/lib/server/crypto";
import {
  DatabaseLike,
  getMemoryStore,
  getPostgresPool,
  getRuntimeContext,
} from "@/lib/server/db";
import { DomainError } from "@/lib/server/inventory-engine";
import {
  readWorkbookFromPostgres,
  writeWorkbookToPostgres,
  writeWorkbookToPostgresClient,
} from "@/lib/server/postgres-store";
import { createInitialWorkbook } from "@/lib/server/sheets-schema";
import { readWorkbook, writeWorkbook } from "@/lib/server/spreadsheet-driver";
import {
  AuthUser,
  UserIntegration,
  WorkbookData,
  WorksheetName,
} from "@/lib/types/inventory";

export const SESSION_COOKIE_NAME = "stok_session";

// Simple per-isolate serialized queue per user workspace (augmented by pg_advisory_xact_lock in Postgres)
const workspaceLocks = new Map<string, Promise<unknown>>();

async function serializeForWorkspace<T>(userId: string, task: () => Promise<T>): Promise<T> {
  const previous = workspaceLocks.get(userId) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  workspaceLocks.set(userId, previous.then(() => current));

  try {
    await previous;
    return await task();
  } finally {
    release();
    if (workspaceLocks.get(userId) === current) {
      workspaceLocks.delete(userId);
    }
  }
}

export async function getSessionPayload(): Promise<SessionPayload | null> {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) return null;
    return {
      userId: session.user.id,
      googleSub: session.user.id,
      email: session.user.email,
      name: session.user.name || session.user.email,
    };
  } catch {
    return null;
  }
}

export async function getNeonAuthBearerToken(): Promise<string | null> {
  try {
    const authWithToken = auth as unknown as {
      token: () => Promise<{ data?: { token?: string } | null }>;
    };
    const res = await authWithToken.token();
    const token = res?.data?.token;
    return typeof token === "string" && token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

export interface WorkspaceSessionContext {
  db: DatabaseLike;
  env: Record<string, unknown>;
  user: AuthUser;
  integrationRow: Record<string, unknown>;
}

export async function provisionOrLoadNeonUser(params: {
  authSub: string;
  email: string;
  name: string;
  avatar?: string;
  storeName?: string;
  withSampleData?: boolean;
}): Promise<{
  user: AuthUser;
  integration: UserIntegration;
  isFirstTime: boolean;
}> {
  const { db } = await getRuntimeContext();
  const now = new Date().toISOString();

  const userRow = await db
    .prepare("SELECT * FROM users WHERE google_sub = ?")
    .bind(params.authSub)
    .first<Record<string, unknown>>();

  let isFirstTime = false;
  let userId: string;

  if (!userRow) {
    isFirstTime = true;
    userId = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO users (id, google_sub, email, name, avatar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(
        userId,
        params.authSub,
        params.email,
        params.name,
        params.avatar ?? "",
        now,
        now
      )
      .run();
  } else {
    userId = String(userRow.id);
    await db
      .prepare("UPDATE users SET email = ?, name = ?, avatar = ?, updated_at = ? WHERE id = ?")
      .bind(params.email, params.name, params.avatar ?? "", now, userId)
      .run();
  }

  let integrationRow = await db
    .prepare("SELECT * FROM user_integrations WHERE user_id = ? AND provider = ?")
    .bind(userId, "neon_postgres")
    .first<Record<string, unknown>>();

  if (!integrationRow) {
    integrationRow = await db
      .prepare("SELECT * FROM user_integrations WHERE user_id = ?")
      .bind(userId)
      .first<Record<string, unknown>>();
  }

  let integration: UserIntegration;

  if (!integrationRow) {
    isFirstTime = true;
    const storeDisplayName =
      params.storeName?.trim() ||
      (params.name.toLowerCase().includes("toko")
        ? params.name
        : `Toko Komputer ${params.name.split(" ")[0] || "Nusantara"}`);
    const workspaceId = `neon-ws-${userId.slice(0, 8)}`;
    const workspaceName = `StokKomputer - ${storeDisplayName}`;

    const initialWorkbook = createInitialWorkbook({
      ownerEmail: params.email,
      ownerSub: params.authSub,
      storeName: storeDisplayName,
      withSampleData: params.withSampleData ?? true,
    });

    const pgPool = getPostgresPool();
    if (pgPool) {
      await writeWorkbookToPostgres(pgPool, userId, initialWorkbook);
    } else {
      getMemoryStore().workbooks.set(userId, initialWorkbook);
    }

    const integrationId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO user_integrations (id, user_id, provider, spreadsheet_id, spreadsheet_name, access_token_encrypted, refresh_token_encrypted, token_expires_at, last_synced_at, storage_mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        integrationId,
        userId,
        "neon_postgres",
        workspaceId,
        workspaceName,
        "",
        "",
        "",
        now,
        "neon_postgres",
        now,
        now
      )
      .run();

    integration = {
      id: integrationId,
      user_id: userId,
      provider: "neon_postgres",
      spreadsheet_id: workspaceId,
      spreadsheet_name: workspaceName,
      storage_mode: "neon_postgres",
      last_synced_at: now,
    };
  } else {
    integration = {
      id: String(integrationRow.id),
      user_id: userId,
      provider: String(integrationRow.provider || "neon_postgres"),
      spreadsheet_id: String(integrationRow.spreadsheet_id),
      spreadsheet_name: String(integrationRow.spreadsheet_name),
      storage_mode: "neon_postgres",
      last_synced_at: integrationRow.last_synced_at
        ? String(integrationRow.last_synced_at)
        : now,
    };
  }

  const user: AuthUser = {
    id: userId,
    google_sub: params.authSub,
    email: params.email,
    name: params.name,
    avatar: params.avatar ?? "",
  };

  return { user, integration, isFirstTime };
}

// Preserved helper for unit test compatibility
export async function provisionOrLoadGoogleUser(params: {
  googleSub: string;
  email: string;
  name: string;
  avatar: string;
  accessToken?: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  mode: "neon_postgres" | "google_sheets" | "demo_d1";
  withSampleData?: boolean;
}) {
  const res = await provisionOrLoadNeonUser({
    authSub: params.googleSub,
    email: params.email,
    name: params.name,
    avatar: params.avatar,
    withSampleData: params.withSampleData,
  });
  const { env } = await getRuntimeContext();
  const sessionToken = params.accessToken
    ? await encryptSecret(params.accessToken, env)
    : `neon-${res.user.id}`;
  return { ...res, sessionToken };
}

export async function requireWorkspaceContext(): Promise<WorkspaceSessionContext> {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    throw new DomainError(
      "Sesi berakhir. Silakan masuk kembali dengan akun Neon Auth Anda.",
      401
    );
  }

  const { db, env } = await getRuntimeContext();
  const provisioned = await provisionOrLoadNeonUser({
    authSub: session.user.id,
    email: session.user.email,
    name: session.user.name || session.user.email,
    avatar: session.user.image || "",
  });

  const integrationRow = await db
    .prepare("SELECT * FROM user_integrations WHERE id = ?")
    .bind(provisioned.integration.id)
    .first<Record<string, unknown>>();

  if (!integrationRow) {
    throw new DomainError("Workspace inventaris belum terhubung.", 404);
  }

  return {
    db,
    env,
    user: provisioned.user,
    integrationRow,
  };
}

export async function readWorkspaceWorkbook() {
  const ctx = await requireWorkspaceContext();
  const { workbook, integration } = await readWorkbook({
    db: ctx.db,
    env: ctx.env,
    integrationRow: ctx.integrationRow,
    userEmail: ctx.user.email,
    userSub: ctx.user.google_sub,
  });
  return { ...ctx, workbook, integration };
}

export async function mutateWorkspaceWorkbook<T>(params: {
  idempotencyKey?: string | null;
  worksheetsToUpdate?: WorksheetName[];
  mutate: (workbook: WorkbookData, ctx: WorkspaceSessionContext) => Promise<T> | T;
}): Promise<{ result: T; syncedAt: string; replayed: boolean }> {
  const ctx = await requireWorkspaceContext();

  return serializeForWorkspace(ctx.user.id, async () => {
    const idemKey = params.idempotencyKey?.trim();
    if (idemKey) {
      const existing = await ctx.db
        .prepare("SELECT * FROM idempotency_keys WHERE key = ? AND user_id = ?")
        .bind(idemKey, ctx.user.id)
        .first<{ response_json: string }>();
      if (existing) {
        return {
          result: JSON.parse(existing.response_json) as T,
          syncedAt: new Date().toISOString(),
          replayed: true,
        };
      }
    }

    const pgPool = getPostgresPool();
    if (pgPool) {
      const client = await pgPool.connect();
      try {
        await client.query("BEGIN");
        // Serialize concurrent writes for the same user across serverless isolates
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [ctx.user.id]);

        const cfgCheck = await client.query(
          "SELECT user_id FROM workspace_configs WHERE user_id = $1 LIMIT 1",
          [ctx.user.id]
        );
        let workbook: WorkbookData;
        if (cfgCheck.rows.length === 0) {
          workbook = createInitialWorkbook({
            ownerEmail: ctx.user.email,
            ownerSub: ctx.user.google_sub,
          });
          await writeWorkbookToPostgresClient(client, ctx.user.id, workbook);
        } else {
          workbook = await readWorkbookFromPostgres(client, ctx.user.id, {
            email: ctx.user.email,
            sub: ctx.user.google_sub,
          });
        }

        const result = await params.mutate(workbook, ctx);

        const syncedAt = await writeWorkbookToPostgresClient(
          client,
          ctx.user.id,
          workbook,
          params.worksheetsToUpdate
        );

        await client.query(
          "UPDATE user_integrations SET last_synced_at = $1, updated_at = $2 WHERE id = $3",
          [syncedAt, syncedAt, String(ctx.integrationRow.id)]
        );

        if (idemKey) {
          await client.query(
            "INSERT INTO idempotency_keys (key, user_id, response_json, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (key) DO NOTHING",
            [idemKey, ctx.user.id, JSON.stringify(result ?? {}), new Date().toISOString()]
          );
        }

        await client.query("COMMIT");
        return { result, syncedAt, replayed: false };
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    }

    // Offline unit-test fallback
    const { workbook } = await readWorkbook({
      db: ctx.db,
      env: ctx.env,
      integrationRow: ctx.integrationRow,
      userEmail: ctx.user.email,
      userSub: ctx.user.google_sub,
    });

    const result = await params.mutate(workbook, ctx);

    const syncedAt = await writeWorkbook({
      db: ctx.db,
      env: ctx.env,
      integrationRow: ctx.integrationRow,
      workbook,
      worksheetsToUpdate: params.worksheetsToUpdate,
    });

    if (idemKey) {
      await ctx.db
        .prepare(
          "INSERT INTO idempotency_keys (key, user_id, response_json, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO NOTHING"
        )
        .bind(idemKey, ctx.user.id, JSON.stringify(result ?? {}), new Date().toISOString())
        .run();
    }

    return { result, syncedAt, replayed: false };
  });
}

export function handleApiError(err: unknown) {
  if (err instanceof DomainError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const message =
    err instanceof Error ? err.message : "Terjadi kesalahan internal pada server.";
  return NextResponse.json({ error: message }, { status: 500 });
}
