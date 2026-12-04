import { Pool } from "pg";
import { WorkbookData } from "@/lib/types/inventory";

export interface DbStatementResult<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
}

export interface DatabaseLike {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      all<T = Record<string, unknown>>(): Promise<DbStatementResult<T>>;
      run(): Promise<{ success: boolean }>;
    };
    first<T = Record<string, unknown>>(): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<DbStatementResult<T>>;
    run(): Promise<{ success: boolean }>;
  };
  exec(sql: string): Promise<unknown>;
}

// Keep D1DatabaseLike alias so existing internal callers compile cleanly
export type D1DatabaseLike = DatabaseLike;

export interface RuntimeContext {
  db: DatabaseLike;
  env: Record<string, unknown>;
}

interface MemoryStore {
  users: Map<string, Record<string, unknown>>;
  user_integrations: Map<string, Record<string, unknown>>;
  workbooks: Map<string, WorkbookData>;
  idempotency_keys: Map<string, Record<string, unknown>>;
  storage_objects: Map<string, Record<string, unknown>>;
}

const globalForDb = globalThis as unknown as {
  __stokPgPool?: Pool;
  __stokSchemaPromise?: Promise<void>;
  __stokMemoryStore?: MemoryStore;
};

export function getMemoryStore(): MemoryStore {
  if (!globalForDb.__stokMemoryStore) {
    globalForDb.__stokMemoryStore = {
      users: new Map(),
      user_integrations: new Map(),
      workbooks: new Map(),
      idempotency_keys: new Map(),
      storage_objects: new Map(),
    };
  }
  return globalForDb.__stokMemoryStore;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    google_sub TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    avatar TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_integrations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'neon_postgres',
    spreadsheet_id TEXT NOT NULL,
    spreadsheet_name TEXT NOT NULL,
    access_token_encrypted TEXT,
    refresh_token_encrypted TEXT,
    token_expires_at TEXT,
    last_synced_at TEXT,
    storage_mode TEXT NOT NULL DEFAULT 'neon_postgres',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_user_integrations_user_provider ON user_integrations(user_id, provider)`,
  `CREATE TABLE IF NOT EXISTS workspace_configs (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    schema_version TEXT NOT NULL DEFAULT '1.0.0',
    store_name TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
    prefix_in TEXT NOT NULL DEFAULT 'IN',
    prefix_out TEXT NOT NULL DEFAULT 'OUT',
    prefix_opname TEXT NOT NULL DEFAULT 'OPN',
    default_min_stock INTEGER NOT NULL DEFAULT 3,
    allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE,
    default_unit_id TEXT NOT NULL,
    default_track_serial BOOLEAN NOT NULL DEFAULT FALSE,
    stock_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    owner_email TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS units (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    symbol TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sku TEXT NOT NULL,
    barcode TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    category_id TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    condition TEXT NOT NULL DEFAULT 'Baru',
    specifications TEXT NOT NULL DEFAULT '',
    unit_id TEXT NOT NULL,
    minimum_stock INTEGER NOT NULL DEFAULT 0,
    storage_location TEXT NOT NULL DEFAULT '',
    track_serial_number BOOLEAN NOT NULL DEFAULT FALSE,
    warranty_period TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_products_user_sku ON products(user_id, sku)`,
  `CREATE TABLE IF NOT EXISTS product_serials (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    serial_number TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'IN_STOCK',
    stock_in_id TEXT NOT NULL DEFAULT '',
    stock_out_id TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_product_serials_product ON product_serials(user_id, product_id)`,
  `CREATE TABLE IF NOT EXISTS stock_in (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_number TEXT NOT NULL,
    transaction_date TEXT NOT NULL,
    supplier_name TEXT NOT NULL DEFAULT '',
    reference_number TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'POSTED',
    reversed_by TEXT NOT NULL DEFAULT '',
    reversed_at TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS stock_in_items (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stock_in_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
    serial_numbers TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stock_in_items_tx ON stock_in_items(user_id, stock_in_id)`,
  `CREATE TABLE IF NOT EXISTS stock_out (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_number TEXT NOT NULL,
    transaction_date TEXT NOT NULL,
    outgoing_type TEXT NOT NULL,
    recipient TEXT NOT NULL DEFAULT '',
    reference_number TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'POSTED',
    reversed_by TEXT NOT NULL DEFAULT '',
    reversed_at TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS stock_out_items (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stock_out_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    serial_numbers TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stock_out_items_tx ON stock_out_items(user_id, stock_out_id)`,
  `CREATE TABLE IF NOT EXISTS stock_opname (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    opname_number TEXT NOT NULL,
    opname_name TEXT NOT NULL,
    opname_date TEXT NOT NULL,
    scope_type TEXT NOT NULL DEFAULT 'ALL',
    scope_category_ids TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'Draft',
    notes TEXT NOT NULL DEFAULT '',
    snapshot_at TEXT NOT NULL DEFAULT '',
    finalized_at TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS stock_opname_items (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    opname_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    system_quantity INTEGER NOT NULL DEFAULT 0,
    physical_quantity INTEGER NOT NULL DEFAULT 0,
    difference INTEGER NOT NULL DEFAULT 0,
    counted_serials TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stock_opname_items_opn ON stock_opname_items(user_id, opname_id)`,
  `CREATE TABLE IF NOT EXISTS stock_adjustments (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    adjustment_number TEXT NOT NULL,
    reference_type TEXT NOT NULL,
    reference_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    system_quantity INTEGER NOT NULL DEFAULT 0,
    adjusted_quantity INTEGER NOT NULL DEFAULT 0,
    difference INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    reference_type TEXT NOT NULL,
    reference_id TEXT NOT NULL,
    reference_number TEXT NOT NULL,
    movement_type TEXT NOT NULL,
    quantity_in INTEGER NOT NULL DEFAULT 0,
    quantity_out INTEGER NOT NULL DEFAULT 0,
    balance_after INTEGER NOT NULL DEFAULT 0,
    transaction_date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(user_id, product_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS backup_logs (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    file_name TEXT NOT NULL,
    record_summary TEXT NOT NULL,
    status TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_backup_logs_created ON backup_logs(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS idempotency_keys (
    key TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS storage_objects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bucket TEXT NOT NULL,
    object_key TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    entity_type TEXT NOT NULL DEFAULT 'product',
    entity_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_storage_objects_user_id ON storage_objects(user_id, created_at DESC)`,
];

function convertPlaceholdersToPg(sql: string): string {
  let idx = 0;
  let inSingleQuote = false;
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== "\\") {
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (ch === "?" && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export function getPostgresPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return null;

  if (!globalForDb.__stokPgPool) {
    globalForDb.__stokPgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    globalForDb.__stokPgPool.on("error", (err) => {
      console.error("[pg pool idle error]", err);
    });
  }
  return globalForDb.__stokPgPool;
}

const REQUIRED_SCHEMA_TABLES = [
  "users",
  "user_integrations",
  "workspace_configs",
  "categories",
  "units",
  "products",
  "product_serials",
  "stock_in",
  "stock_in_items",
  "stock_out",
  "stock_out_items",
  "stock_opname",
  "stock_opname_items",
  "stock_adjustments",
  "stock_movements",
  "audit_logs",
  "backup_logs",
  "idempotency_keys",
  "storage_objects",
];

const SCHEMA_READY_SQL = `SELECT (${REQUIRED_SCHEMA_TABLES.map(
  (t) => `to_regclass('public.${t}') IS NOT NULL`
).join(" AND ")} AND EXISTS (
  SELECT 1
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'products'
    AND column_name = 'condition'
)) AS ready`;

async function ensurePostgresSchema(pool: Pool): Promise<void> {
  if (globalForDb.__stokSchemaPromise) {
    return globalForDb.__stokSchemaPromise;
  }

  globalForDb.__stokSchemaPromise = (async () => {
    const check = await pool.query<{ ready: boolean }>(SCHEMA_READY_SQL);
    if (check.rows[0]?.ready) {
      return;
    }

    const migrationUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
    if (!migrationUrl) return;

    const ddlPool = new Pool({ connectionString: migrationUrl, max: 1 });
    try {
      await ddlPool.query([
        ...SCHEMA_STATEMENTS,
        `ALTER TABLE products ADD COLUMN IF NOT EXISTS condition TEXT NOT NULL DEFAULT 'Baru'`,
      ].join(";\n"));
    } finally {
      await ddlPool.end();
    }
  })().catch((err) => {
    globalForDb.__stokSchemaPromise = undefined;
    throw err;
  });

  return globalForDb.__stokSchemaPromise;
}

function createPostgresAdapter(pool: Pool): DatabaseLike {
  const makeRunner = (sql: string, params: unknown[]) => {
    const pgSql = convertPlaceholdersToPg(sql);
    return {
      async first<T = Record<string, unknown>>(): Promise<T | null> {
        const res = await pool.query(pgSql, params);
        return (res.rows[0] as T | undefined) ?? null;
      },
      async all<T = Record<string, unknown>>(): Promise<DbStatementResult<T>> {
        const res = await pool.query(pgSql, params);
        return { results: res.rows as T[], success: true };
      },
      async run(): Promise<{ success: boolean }> {
        await pool.query(pgSql, params);
        return { success: true };
      },
    };
  };

  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return makeRunner(sql, values);
        },
        ...makeRunner(sql, []),
      };
    },
    async exec(sql: string) {
      return pool.query(sql);
    },
  };
}

// Lightweight fallback adapter used only when DATABASE_URL is unavailable (e.g. offline unit tests)
function createMemoryDb(): DatabaseLike {
  const store = getMemoryStore();

  const execute = <T = Record<string, unknown>>(
    sql: string,
    params: unknown[]
  ): { first: T | null; all: T[] } => {
    const normalized = sql.replace(/\s+/g, " ").trim();

    if (
      normalized.startsWith("CREATE TABLE") ||
      normalized.startsWith("CREATE UNIQUE INDEX") ||
      normalized.startsWith("CREATE INDEX")
    ) {
      return { first: null, all: [] };
    }

    if (normalized.startsWith("SELECT * FROM users WHERE google_sub =")) {
      const sub = String(params[0]);
      for (const row of store.users.values()) {
        if (row.google_sub === sub) return { first: row as T, all: [row as T] };
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("SELECT * FROM users WHERE id =")) {
      const row = store.users.get(String(params[0])) ?? null;
      return { first: row as T | null, all: row ? [row as T] : [] };
    }

    if (normalized.startsWith("INSERT INTO users")) {
      const [id, google_sub, email, name, avatar, created_at, updated_at] = params;
      if (normalized.includes("ON CONFLICT") && store.users.has(String(id))) {
        return { first: null, all: [] };
      }
      store.users.set(String(id), {
        id,
        google_sub,
        email,
        name,
        avatar,
        created_at,
        updated_at,
      });
      return { first: null, all: [] };
    }

    if (normalized.startsWith("UPDATE users SET")) {
      const [email, name, avatar, updated_at, id] = params;
      const existing = store.users.get(String(id));
      if (existing) {
        store.users.set(String(id), {
          ...existing,
          email,
          name,
          avatar,
          updated_at,
        });
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("SELECT * FROM user_integrations WHERE id =")) {
      const row = store.user_integrations.get(String(params[0])) ?? null;
      return { first: row as T | null, all: row ? [row as T] : [] };
    }

    if (normalized.startsWith("SELECT * FROM user_integrations WHERE user_id =")) {
      const uid = String(params[0]);
      for (const row of store.user_integrations.values()) {
        if (row.user_id === uid && (!params[1] || row.provider === params[1])) {
          return { first: row as T, all: [row as T] };
        }
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("INSERT INTO user_integrations")) {
      const [
        id,
        user_id,
        provider,
        spreadsheet_id,
        spreadsheet_name,
        access_token_encrypted,
        refresh_token_encrypted,
        token_expires_at,
        last_synced_at,
        storage_mode,
        created_at,
        updated_at,
      ] = params;
      store.user_integrations.set(String(id), {
        id,
        user_id,
        provider,
        spreadsheet_id,
        spreadsheet_name,
        access_token_encrypted,
        refresh_token_encrypted,
        token_expires_at,
        last_synced_at,
        storage_mode,
        created_at,
        updated_at,
      });
      return { first: null, all: [] };
    }

    if (normalized.startsWith("UPDATE user_integrations SET last_synced_at =")) {
      const [synced, updated, id] = params;
      const existing = store.user_integrations.get(String(id));
      if (existing) {
        store.user_integrations.set(String(id), {
          ...existing,
          last_synced_at: synced,
          updated_at: updated,
        });
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("UPDATE user_integrations SET spreadsheet_name =")) {
      const [name, synced, updated, id] = params;
      const existing = store.user_integrations.get(String(id));
      if (existing) {
        store.user_integrations.set(String(id), {
          ...existing,
          spreadsheet_name: name,
          last_synced_at: synced,
          updated_at: updated,
        });
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("SELECT * FROM idempotency_keys WHERE key =")) {
      const row = store.idempotency_keys.get(String(params[0])) ?? null;
      if (row && row.user_id === params[1]) {
        return { first: row as T, all: [row as T] };
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("INSERT INTO idempotency_keys")) {
      const [key, user_id, response_json, created_at] = params;
      if (!store.idempotency_keys.has(String(key))) {
        store.idempotency_keys.set(String(key), {
          key,
          user_id,
          response_json,
          created_at,
        });
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("INSERT INTO storage_objects")) {
      const [id, user_id, bucket, object_key, file_name, content_type, size_bytes, entity_type, entity_id, created_at] =
        params;
      store.storage_objects.set(String(object_key), {
        id,
        user_id,
        bucket,
        object_key,
        file_name,
        content_type,
        size_bytes,
        entity_type,
        entity_id,
        created_at,
      });
      return { first: null, all: [] };
    }

    if (normalized.startsWith("SELECT * FROM storage_objects WHERE object_key =")) {
      const row = store.storage_objects.get(String(params[0])) ?? null;
      if (row && (!params[1] || row.user_id === params[1])) {
        return { first: row as T, all: [row as T] };
      }
      return { first: null, all: [] };
    }

    if (normalized.startsWith("SELECT * FROM storage_objects WHERE user_id =")) {
      const uid = String(params[0]);
      const entityType = params[1] ? String(params[1]) : null;
      const items = Array.from(store.storage_objects.values())
        .filter((r) => r.user_id === uid && (!entityType || r.entity_type === entityType))
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return { first: (items[0] as T) ?? null, all: items as T[] };
    }

    return { first: null, all: [] };
  };

  const makeRunner = (sql: string, params: unknown[]) => ({
    async first<T = Record<string, unknown>>() {
      return execute<T>(sql, params).first;
    },
    async all<T = Record<string, unknown>>() {
      return { results: execute<T>(sql, params).all, success: true };
    },
    async run() {
      execute(sql, params);
      return { success: true };
    },
  });

  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return makeRunner(sql, values);
        },
        ...makeRunner(sql, []),
      };
    },
    async exec() {
      return {};
    },
  };
}

export async function getRuntimeContext(): Promise<RuntimeContext> {
  const pool = getPostgresPool();
  if (pool) {
    await ensurePostgresSchema(pool);
    return {
      db: createPostgresAdapter(pool),
      env: process.env as Record<string, unknown>,
    };
  }
  return { db: createMemoryDb(), env: process.env as Record<string, unknown> };
}
