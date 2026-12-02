"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wrench,
  XCircle,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { usePwa } from "@/components/PwaManager";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { authClient } from "@/lib/auth/client";
import { formatDateTimeId } from "@/lib/client/format";
import { AuditLogRecord, UnitRecord, WorkspaceConfig } from "@/lib/types/inventory";

interface NeonSystemStatus {
  branch: string;
  branchId: string;
  services: {
    postgres: { ok: boolean; error?: string };
    auth: { ok: boolean; baseUrl: string; userId: string; email: string };
    objectStorage: {
      ok: boolean;
      bucket: string;
      endpoint: string;
      objectCountSample?: number;
      error?: string;
    };
    functions: {
      ok: boolean;
      url: string;
      details?: Record<string, unknown>;
      error?: string;
    };
  };
}

export default function PengaturanPage() {
  const {
    authenticated,
    user,
    integration,
    setSyncing,
    setSynced,
    setSyncFailed,
    refreshSession,
    showToast,
    logout,
  } = useWorkspace();
  const { canInstall, isInstalled, isIOS, promptInstall } = usePwa();

  const [config, setConfig] = useState<WorkspaceConfig | null>(null);
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [neonStatus, setNeonStatus] = useState<NeonSystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Password update state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [showPasswords, setShowPasswords] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const [res, sysRes] = await Promise.all([
        fetch("/api/settings", { cache: "no-store" }),
        fetch("/api/system/neon", { cache: "no-store" }),
      ]);
      const data = (await res.json()) as {
        config: WorkspaceConfig;
        units: UnitRecord[];
        audit_logs: AuditLogRecord[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat pengaturan.");
      setConfig(data.config);
      setUnits(data.units);
      setAuditLogs(data.audit_logs);

      if (sysRes.ok) {
        const sysData = (await sysRes.json()) as NeonSystemStatus;
        setNeonStatus(sysData);
      }
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, [authenticated, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadSettings(), 0);
    return () => clearTimeout(t);
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setSyncing();
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store_name: config.store_name,
          timezone: config.timezone,
          date_format: config.date_format,
          prefix_in: config.prefix_in,
          prefix_out: config.prefix_out,
          prefix_opname: config.prefix_opname,
          default_min_stock: config.default_min_stock,
          allow_negative_stock: config.allow_negative_stock,
          default_unit_id: config.default_unit_id,
          default_track_serial: config.default_track_serial,
          stock_alert_enabled: config.stock_alert_enabled,
        }),
      });
      const data = (await res.json()) as {
        config: WorkspaceConfig;
        syncedAt?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan pengaturan.");
      setConfig(data.config);
      setSynced(data.syncedAt);
      await refreshSession();
      showToast("success", "Pengaturan toko berhasil disimpan.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleAction = async (action: "repair_schema" | "seed_sample") => {
    setSaving(true);
    setSyncing();
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as {
        message?: string;
        syncedAt?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Aksi gagal dijalankan.");
      setSynced(data.syncedAt);
      showToast("success", data.message || "Berhasil.");
      await loadSettings();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menjalankan aksi.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError("Masukkan password saat ini.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("Password baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Konfirmasi password baru tidak cocok.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("Password baru harus berbeda dari password saat ini.");
      return;
    }

    setChangingPassword(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });
      if (error) {
        const msg = error.message || "Gagal memperbarui password.";
        if (msg.toLowerCase().includes("invalid password") || msg.toLowerCase().includes("incorrect")) {
          throw new Error("Password saat ini tidak sesuai.");
        }
        if (msg.toLowerCase().includes("short")) {
          throw new Error("Password baru minimal 8 karakter.");
        }
        throw new Error(msg);
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Password akun berhasil diperbarui.");
      showToast("success", "Password akun berhasil diperbarui.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memperbarui password.";
      setPasswordError(msg);
      showToast("error", msg);
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <AppShell
      title="Pengaturan"
      subtitle="Konfigurasi akun, status backend Neon, dan aturan inventaris toko tunggal"
      onRetrySync={loadSettings}
    >
      {loading || !config ? (
        <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (
        <div className="space-y-6">
          {/* Account & Neon Backend Status */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-slate-900">Akun Neon Auth</h2>
              <div className="mt-4 flex items-center gap-3.5">
                {user?.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatar}
                    alt={user.name}
                    className="h-12 w-12 rounded-full border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-base font-bold text-[#2563EB]">
                    {(user?.name || "U").slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900">{user?.name}</p>
                  <p className="truncate text-xs text-slate-500">{user?.email}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    Neon Auth ID: {user?.google_sub}
                  </p>
                </div>
              </div>

              <dl className="mt-4 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Mode Aplikasi</dt>
                  <dd className="font-semibold text-[#1562D8]">
                    Toko Tunggal (1 Cabang)
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Nama Toko</dt>
                  <dd className="font-semibold text-slate-900">
                    {config.store_name || integration?.spreadsheet_name}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">ID Toko</dt>
                  <dd className="font-mono text-slate-700">
                    {integration?.spreadsheet_id}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Sinkronisasi Terakhir</dt>
                  <dd className="text-slate-700">
                    {formatDateTimeId(integration?.last_synced_at)}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleAction("repair_schema")}
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Verifikasi Skema</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleAction("seed_sample")}
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <span>Muat Data Contoh</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Status Layanan Neon
                  </h2>
                  <p className="text-xs text-slate-500">
                    Database Branch: <span className="font-mono font-semibold">{neonStatus?.branch || "production"}</span>{" "}
                    {neonStatus?.branchId ? `(${neonStatus.branchId})` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadSettings}
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cek Ulang</span>
                </button>
              </div>

              {neonStatus && (
                <ul className="mt-4 space-y-2.5 text-xs">
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Database className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-slate-900">Lakebase Postgres</p>
                        <p className="text-[11px] text-slate-500">Driver pg Pool (DATABASE_URL)</p>
                      </div>
                    </div>
                    {neonStatus.services.postgres.ok ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Terhubung
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-800">
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                        Gagal
                      </span>
                    )}
                  </li>

                  <li className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">Neon Auth</p>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {neonStatus.services.auth.baseUrl}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Aktif
                    </span>
                  </li>

                  <li className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Cloud className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">Neon Object Storage</p>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          Bucket: {neonStatus.services.objectStorage.bucket}
                        </p>
                      </div>
                    </div>
                    {neonStatus.services.objectStorage.ok ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Terhubung
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-800">
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                        Gagal
                      </span>
                    )}
                  </li>

                  <li className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Zap className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">Neon Functions (inventory)</p>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {neonStatus.services.functions.url}
                        </p>
                      </div>
                    </div>
                    {neonStatus.services.functions.ok ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Online
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-800">
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                        Offline
                      </span>
                    )}
                  </li>
                </ul>
              )}
            </section>
          </div>

          {/* Store & Inventory Form */}
          <form
            onSubmit={handleSave}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5"
          >
            <h2 className="text-base font-bold text-slate-900">
              Pengaturan Toko &amp; Aturan Inventaris
            </h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="set-store" className="block text-xs font-semibold text-slate-700">
                  Nama Toko / Usaha
                </label>
                <input
                  id="set-store"
                  type="text"
                  required
                  value={config.store_name}
                  onChange={(e) =>
                    setConfig({ ...config, store_name: e.target.value })
                  }
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="set-tz" className="block text-xs font-semibold text-slate-700">
                  Zona Waktu
                </label>
                <select
                  id="set-tz"
                  value={config.timezone}
                  onChange={(e) =>
                    setConfig({ ...config, timezone: e.target.value })
                  }
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                  <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                  <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                </select>
              </div>

              <div>
                <label htmlFor="set-pre-in" className="block text-xs font-semibold text-slate-700">
                  Prefix Barang Masuk
                </label>
                <input
                  id="set-pre-in"
                  type="text"
                  value={config.prefix_in}
                  onChange={(e) =>
                    setConfig({ ...config, prefix_in: e.target.value })
                  }
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="set-pre-out" className="block text-xs font-semibold text-slate-700">
                  Prefix Barang Keluar
                </label>
                <input
                  id="set-pre-out"
                  type="text"
                  value={config.prefix_out}
                  onChange={(e) =>
                    setConfig({ ...config, prefix_out: e.target.value })
                  }
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="set-pre-opn" className="block text-xs font-semibold text-slate-700">
                  Prefix Stok Opname
                </label>
                <input
                  id="set-pre-opn"
                  type="text"
                  value={config.prefix_opname}
                  onChange={(e) =>
                    setConfig({ ...config, prefix_opname: e.target.value })
                  }
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="set-min" className="block text-xs font-semibold text-slate-700">
                  Stok Minimum Default
                </label>
                <input
                  id="set-min"
                  type="text"
                  inputMode="numeric"
                  value={String(config.default_min_stock)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      default_min_stock:
                        Number.parseInt(e.target.value.replace(/[^0-9]/g, "") || "0", 10) ||
                        0,
                    })
                  }
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="set-unit" className="block text-xs font-semibold text-slate-700">
                  Satuan Default
                </label>
                <select
                  id="set-unit"
                  value={config.default_unit_id}
                  onChange={(e) =>
                    setConfig({ ...config, default_unit_id: e.target.value })
                  }
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <label className="flex items-center gap-3 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={config.allow_negative_stock}
                  onChange={(e) =>
                    setConfig({ ...config, allow_negative_stock: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span>
                  Izinkan stok negatif saat barang keluar (tidak disarankan untuk kontrol stok ketat)
                </span>
              </label>

              <label className="flex items-center gap-3 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={config.default_track_serial}
                  onChange={(e) =>
                    setConfig({ ...config, default_track_serial: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span>Aktifkan pelacakan nomor seri secara default untuk barang baru</span>
              </label>

              <label className="flex items-center gap-3 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={config.stock_alert_enabled}
                  onChange={(e) =>
                    setConfig({ ...config, stock_alert_enabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span>Tampilkan indikator peringatan stok menipis dan habis di Beranda</span>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="touch-target rounded-xl bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {saving ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
            </div>
          </form>

          {/* Account Password Update Section */}
          <form
            onSubmit={handleChangePassword}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#1562D8]">
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Keamanan &amp; Ubah Password
                  </h2>
                  <p className="text-xs text-slate-500">
                    Perbarui password akun yang sedang masuk ({user?.email})
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPasswords((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sembunyikan</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tampilkan</span>
                  </>
                )}
              </button>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {passwordError}
              </div>
            )}

            {passwordSuccess && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                {passwordSuccess}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="pw-current"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password Saat Ini
                </label>
                <input
                  id="pw-current"
                  type={showPasswords ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Masukkan password lama"
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pw-new"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password Baru
                </label>
                <input
                  id="pw-new"
                  type={showPasswords ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pw-confirm"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Konfirmasi Password Baru
                </label>
                <input
                  id="pw-confirm"
                  type={showPasswords ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password baru"
                  className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>
            </div>

            <label className="flex items-center gap-3 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={revokeOtherSessions}
                onChange={(e) => setRevokeOtherSessions(e.target.checked)}
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>Keluar dari sesi login di perangkat lain setelah password diubah</span>
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={changingPassword}
                className="touch-target rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {changingPassword ? "Memperbarui..." : "Perbarui Password"}
              </button>
            </div>
          </form>

          {/* PWA Install Section */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#1562D8]">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Instalasi Aplikasi (PWA)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Pasang OK Computer di perangkat Anda untuk akses cepat seperti aplikasi native.
                  </p>
                </div>
              </div>

              {isInstalled ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Aplikasi Terpasang</span>
                </span>
              ) : canInstall ? (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="touch-target inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Install Aplikasi</span>
                </button>
              ) : null}
            </div>

            {!isInstalled && !canInstall && (
              <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                {isIOS
                  ? 'Untuk memasang di iPhone/iPad: ketuk tombol Bagikan (ikon kotak dengan panah ke atas) di Safari, lalu pilih "Tambah ke Layar Utama".'
                  : 'Gunakan ikon install di bilah alamat browser (Chrome/Edge) atau menu browser "Install app" / "Tambahkan ke layar utama".'}
              </p>
            )}
          </section>

          {/* Audit Log */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">
              Log Aktivitas (Audit Trail)
            </h2>
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {auditLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-700">
                      [{log.action}]
                    </span>{" "}
                    <span className="text-slate-900">{log.summary}</span>
                  </div>
                  <span className="text-slate-500 tabular-nums">
                    {formatDateTimeId(log.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </AppShell>
  );
}
