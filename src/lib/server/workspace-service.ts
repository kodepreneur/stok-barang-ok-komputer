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
export const SINGLE_STORE_WORKSPACE_ID = "single-store";
export const SINGLE_STORE_INTEGRATION_CODE = "store-ok-computer";
export const SINGLE_STORE_DEFAULT_NAME = "OK Computer";

// Simple per-isolate serialized queue for the single store workspace (augmented by pg_advisory_xact_lock in Postgres)
const workspaceLocks = new Map<string, Promise<unknown>>();

async function serializeForWorkspace<T>(workspaceId: string, task: () => Promise<T>): Promise<T> {
  const previous = workspaceLocks.get(workspaceId) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  workspaceLocks.set(workspaceId, previous.then(() => current));

  try {
    await previous;
    return await task();
  } finally {
    release();
    if (workspaceLocks.get(workspaceId) === current) {
      workspaceLocks.delete(workspaceId);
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
  workspaceId: string;
  integrationRow: Record<string, unknown>;
}

async function ensureSingleStoreAnchor(
  db: DatabaseLike,
  ownerEmail: string,
  now: string
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO users (id, google_sub, email, name, avatar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING"
    )
    .bind(
      SINGLE_STORE_WORKSPACE_ID,
      SINGLE_STORE_WORKSPACE_ID,
      ownerEmail,
      SINGLE_STORE_DEFAULT_NAME,
      "",
      now,
      now
    )
    .run();
}

export async function getSingleStoreStatus(): Promise<{
  storeInitialized: boolean;
  storeName: string;
}> {
  const { db } = await getRuntimeContext();
  let integrationRow = await db
    .prepare("SELECT * FROM user_integrations WHERE user_id = ? AND provider = ?")
    .bind(SINGLE_STORE_WORKSPACE_ID, "neon_postgres")
    .first<Record<string, unknown>>();

  if (!integrationRow) {
    integrationRow = await db
      .prepare("SELECT * FROM user_integrations WHERE user_id = ?")
      .bind(SINGLE_STORE_WORKSPACE_ID)
      .first<Record<string, unknown>>();
  }

  return {
    storeInitialized: Boolean(integrationRow),
    storeName: integrationRow?.spreadsheet_name
      ? String(integrationRow.spreadsheet_name)
      : SINGLE_STORE_DEFAULT_NAME,
  };
}

function mapIntegrationRow(
  integrationRow: Record<string, unknown>,
  fallbackNow: string
): UserIntegration {
  return {
    id: String(integrationRow.id),
    user_id: SINGLE_STORE_WORKSPACE_ID,
    provider: String(integrationRow.provider || "neon_postgres"),
    spreadsheet_id: String(integrationRow.spreadsheet_id),
    spreadsheet_name: String(integrationRow.spreadsheet_name),
    storage_mode: "neon_postgres" as const,
    last_synced_at: integrationRow.last_synced_at
      ? String(integrationRow.last_synced_at)
      : fallbackNow,
  };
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
  integrationRow: Record<string, unknown>;
  isFirstTime: boolean;
}> {
  const { db } = await getRuntimeContext();
  const now = new Date().toISOString();
  const avatar = params.avatar ?? "";

  const [userRow, fastIntegrationRow] = await Promise.all([
    db
      .prepare("SELECT * FROM users WHERE google_sub = ?")
      .bind(params.authSub)
      .first<Record<string, unknown>>(),
    db
      .prepare("SELECT * FROM user_integrations WHERE user_id = ? AND provider = ?")
      .bind(SINGLE_STORE_WORKSPACE_ID, "neon_postgres")
      .first<Record<string, unknown>>(),
  ]);

  let userId: string;
  let userWritePromise: Promise<unknown> | null = null;

  if (!userRow) {
    userId = crypto.randomUUID();
    userWritePromise = db
      .prepare(
        "INSERT INTO users (id, google_sub, email, name, avatar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(
        userId,
        params.authSub,
        params.email,
        params.name,
        avatar,
        now,
        now
      )
      .run();
  } else {
    userId = String(userRow.id);
    const profileChanged =
      String(userRow.email ?? "") !== params.email ||
      String(userRow.name ?? "") !== params.name ||
      String(userRow.avatar ?? "") !== avatar;
    if (profileChanged) {
      userWritePromise = db
        .prepare("UPDATE users SET email = ?, name = ?, avatar = ?, updated_at = ? WHERE id = ?")
        .bind(params.email, params.name, avatar, now, userId)
        .run();
    }
  }

  let integrationResult: {
    integration: UserIntegration;
    integrationRow: Record<string, unknown>;
    isFirstTime: boolean;
  };

  if (fastIntegrationRow) {
    integrationResult = {
      isFirstTime: false,
      integrationRow: fastIntegrationRow,
      integration: mapIntegrationRow(fastIntegrationRow, now),
    };
  } else {
    // Single-tenant, single-branch: serialize initial store creation across concurrent logins
    integrationResult = await serializeForWorkspace(
      SINGLE_STORE_WORKSPACE_ID,
      async () => {
        let integrationRow = await db
          .prepare("SELECT * FROM user_integrations WHERE user_id = ? AND provider = ?")
          .bind(SINGLE_STORE_WORKSPACE_ID, "neon_postgres")
          .first<Record<string, unknown>>();

        if (!integrationRow) {
          integrationRow = await db
            .prepare("SELECT * FROM user_integrations WHERE user_id = ?")
            .bind(SINGLE_STORE_WORKSPACE_ID)
            .first<Record<string, unknown>>();
        }

        if (!integrationRow) {
          await ensureSingleStoreAnchor(db, params.email, now);

          const storeDisplayName = params.storeName?.trim() || SINGLE_STORE_DEFAULT_NAME;
          const workspaceId = SINGLE_STORE_INTEGRATION_CODE;
          const workspaceName = storeDisplayName;

          const initialWorkbook = createInitialWorkbook({
            ownerEmail: params.email,
            ownerSub: SINGLE_STORE_WORKSPACE_ID,
            storeName: storeDisplayName,
            withSampleData: params.withSampleData ?? true,
          });

          const pgPool = getPostgresPool();
          if (pgPool) {
            await writeWorkbookToPostgres(pgPool, SINGLE_STORE_WORKSPACE_ID, initialWorkbook);
          } else {
            getMemoryStore().workbooks.set(SINGLE_STORE_WORKSPACE_ID, initialWorkbook);
          }

          const integrationId = crypto.randomUUID();
          await db
            .prepare(
              `INSERT INTO user_integrations (id, user_id, provider, spreadsheet_id, spreadsheet_name, access_token_encrypted, refresh_token_encrypted, token_expires_at, last_synced_at, storage_mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              integrationId,
              SINGLE_STORE_WORKSPACE_ID,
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

          const createdRow: Record<string, unknown> = {
            id: integrationId,
            user_id: SINGLE_STORE_WORKSPACE_ID,
            provider: "neon_postgres",
            spreadsheet_id: workspaceId,
            spreadsheet_name: workspaceName,
            access_token_encrypted: "",
            refresh_token_encrypted: "",
            token_expires_at: "",
            last_synced_at: now,
            storage_mode: "neon_postgres",
            created_at: now,
            updated_at: now,
          };

          return {
            isFirstTime: true,
            integrationRow: createdRow,
            integration: mapIntegrationRow(createdRow, now),
          };
        }

        return {
          isFirstTime: false,
          integrationRow,
          integration: mapIntegrationRow(integrationRow, now),
        };
      }
    );
  }

  if (userWritePromise) {
    await userWritePromise;
  }

  const user: AuthUser = {
    id: userId,
    google_sub: params.authSub,
    email: params.email,
    name: params.name,
    avatar,
  };

  return {
    user,
    integration: integrationResult.integration,
    integrationRow: integrationResult.integrationRow,
    isFirstTime: integrationResult.isFirstTime,
  };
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
  const [{ data: session }, { db, env }] = await Promise.all([
    auth.getSession(),
    getRuntimeContext(),
  ]);
  if (!session?.user) {
    throw new DomainError(
      "Sesi berakhir. Silakan masuk kembali dengan akun Neon Auth Anda.",
      401
    );
  }

  const provisioned = await provisionOrLoadNeonUser({
    authSub: session.user.id,
    email: session.user.email,
    name: session.user.name || session.user.email,
    avatar: session.user.image || "",
  });

  if (!provisioned.integrationRow) {
    throw new DomainError("Workspace inventaris belum terhubung.", 404);
  }

  return {
    db,
    env,
    user: provisioned.user,
    workspaceId: SINGLE_STORE_WORKSPACE_ID,
    integrationRow: provisioned.integrationRow,
  };
}

export async function readWorkspaceWorkbook(existingCtx?: WorkspaceSessionContext) {
  const ctx = existingCtx ?? (await requireWorkspaceContext());
  const { workbook, integration } = await readWorkbook({
    db: ctx.db,
    env: ctx.env,
    integrationRow: ctx.integrationRow,
    userEmail: ctx.user.email,
    userSub: ctx.workspaceId,
  });
  return { ...ctx, workbook, integration };
}

export async function mutateWorkspaceWorkbook<T>(params: {
  idempotencyKey?: string | null;
  worksheetsToUpdate?: WorksheetName[];
  mutate: (workbook: WorkbookData, ctx: WorkspaceSessionContext) => Promise<T> | T;
}): Promise<{ result: T; syncedAt: string; replayed: boolean }> {
  const ctx = await requireWorkspaceContext();

  return serializeForWorkspace(ctx.workspaceId, async () => {
    const idemKey = params.idempotencyKey?.trim();
    if (idemKey) {
      const existing = await ctx.db
        .prepare("SELECT * FROM idempotency_keys WHERE key = ? AND user_id = ?")
        .bind(idemKey, ctx.workspaceId)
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
        // Serialize concurrent writes for the single store across serverless isolates
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [ctx.workspaceId]);

        const cfgCheck = await client.query(
          "SELECT user_id FROM workspace_configs WHERE user_id = $1 LIMIT 1",
          [ctx.workspaceId]
        );
        let workbook: WorkbookData;
        if (cfgCheck.rows.length === 0) {
          workbook = createInitialWorkbook({
            ownerEmail: ctx.user.email,
            ownerSub: ctx.workspaceId,
            storeName: SINGLE_STORE_DEFAULT_NAME,
          });
          await writeWorkbookToPostgresClient(client, ctx.workspaceId, workbook);
        } else {
          workbook = await readWorkbookFromPostgres(client, ctx.workspaceId, {
            email: ctx.user.email,
            sub: ctx.workspaceId,
          });
        }

        const result = await params.mutate(workbook, ctx);

        const syncedAt = await writeWorkbookToPostgresClient(
          client,
          ctx.workspaceId,
          workbook,
          params.worksheetsToUpdate
        );

        await client.query(
          "UPDATE user_integrations SET spreadsheet_name = $1, last_synced_at = $2, updated_at = $3 WHERE id = $4",
          [workbook.config.store_name, syncedAt, syncedAt, String(ctx.integrationRow.id)]
        );

        if (idemKey) {
          await client.query(
            "INSERT INTO idempotency_keys (key, user_id, response_json, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (key) DO NOTHING",
            [idemKey, ctx.workspaceId, JSON.stringify(result ?? {}), new Date().toISOString()]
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
      userSub: ctx.workspaceId,
    });

    const result = await params.mutate(workbook, ctx);

    const syncedAt = await writeWorkbook({
      db: ctx.db,
      env: ctx.env,
      integrationRow: ctx.integrationRow,
      workbook,
      worksheetsToUpdate: params.worksheetsToUpdate,
    });

    await ctx.db
      .prepare(
        "UPDATE user_integrations SET spreadsheet_name = ?, last_synced_at = ?, updated_at = ? WHERE id = ?"
      )
      .bind(
        workbook.config.store_name,
        syncedAt,
        syncedAt,
        String(ctx.integrationRow.id)
      )
      .run();

    if (idemKey) {
      await ctx.db
        .prepare(
          "INSERT INTO idempotency_keys (key, user_id, response_json, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO NOTHING"
        )
        .bind(idemKey, ctx.workspaceId, JSON.stringify(result ?? {}), new Date().toISOString())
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
