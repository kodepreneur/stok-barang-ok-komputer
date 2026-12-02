-- Single-Tenant, Single-Branch Store Anchor
-- Seluruh pengguna yang terautentikasi melalui Neon Auth mengelola satu toko komputer tunggal
-- dengan workspace canonical user_id = 'single-store'.

INSERT INTO users (id, google_sub, email, name, avatar, created_at, updated_at)
VALUES (
  'single-store',
  'single-store',
  'store@okcomputer.local',
  'OK Computer',
  '',
  NOW()::text,
  NOW()::text
)
ON CONFLICT (id) DO NOTHING;
