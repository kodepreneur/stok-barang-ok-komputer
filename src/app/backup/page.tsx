"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CloudUpload, Download, ExternalLink, FileSpreadsheet, RotateCcw, Upload } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDateTimeId, formatNumber } from "@/lib/client/format";
import { BackupLogRecord } from "@/lib/types/inventory";

interface CloudBackupItem {
  id: string;
  object_key: string;
  file_name: string;
  size_bytes: number;
  created_at: string;
  proxyUrl: string;
  presignedUrl: string;
}

interface ValidationPreview {
  valid: boolean;
  errors: string[];
  warnings: string[];
  ownerMatch: boolean;
  backupOwnerEmail: string;
  schemaVersion: string;
  backupAt: string;
  counts: {
    categories: number;
    units: number;
    products: number;
    product_serials: number;
    stock_in: number;
    stock_out: number;
    stock_opname: number;
    stock_adjustments: number;
    stock_movements: number;
  };
}

export default function BackupRestorePage() {
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [logs, setLogs] = useState<BackupLogRecord[]>([]);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);

  // Restore state
  const [selectedFileName, setSelectedFileName] = useState("");
  const [parsedPayload, setParsedPayload] = useState<unknown>(null);
  const [validation, setValidation] = useState<ValidationPreview | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [allowCrossAccount, setAllowCrossAccount] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const loadLogs = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const [res, cloudRes] = await Promise.all([
        fetch("/api/backup/restore", { cache: "no-store" }),
        fetch("/api/backup/cloud", { cache: "no-store" }),
      ]);
      const data = (await res.json()) as {
        backup_logs: BackupLogRecord[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat riwayat backup.");
      setLogs(data.backup_logs);

      if (cloudRes.ok) {
        const cloudData = (await cloudRes.json()) as { backups?: CloudBackupItem[] };
        setCloudBackups(cloudData.backups ?? []);
      }
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, [authenticated, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadLogs(), 0);
    return () => clearTimeout(t);
  }, [loadLogs]);

  const handleDownload = async (type: "json" | "xlsx") => {
    setDownloading(type);
    setSyncing();
    try {
      const url = type === "json" ? "/api/backup/json" : "/api/backup/xlsx";
      const res = await fetch(url);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Gagal membuat file backup.");
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      const fileName =
        match?.[1] ??
        (type === "json" ? "backup-stok.json" : "inventaris-toko-komputer.xlsx");

      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);

      setSynced();
      showToast(
        "success",
        type === "json"
          ? "Backup JSON berhasil diunduh."
          : "Ekspor Excel (.xlsx) berhasil diunduh."
      );
      await loadLogs();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal mengunduh.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setDownloading(null);
    }
  };

  const handleCloudBackup = async () => {
    setDownloading("cloud");
    setSyncing();
    try {
      const res = await fetch("/api/backup/cloud", { method: "POST" });
      const data = (await res.json()) as {
        syncedAt?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan backup ke Object Storage.");
      setSynced(data.syncedAt);
      showToast("success", data.message || "Backup berhasil disimpan ke Neon Object Storage.");
      await loadLogs();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan backup.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setDownloading(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setParseError(null);
    setValidation(null);
    setParsedPayload(null);
    setAllowCrossAccount(false);

    if (!file) return;
    setSelectedFileName(file.name);

    try {
      const text = await file.text();
      const json = JSON.parse(text) as unknown;
      setParsedPayload(json);

      setSyncing();
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "validate", payload: json }),
      });
      const data = (await res.json()) as {
        validation: ValidationPreview;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memvalidasi file backup.");
      setValidation(data.validation);
      setSynced();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "File tidak dapat dibaca sebagai JSON yang valid.";
      setParseError(msg);
      setSyncFailed(msg);
    }
  };

  const handleRestore = async () => {
    if (!parsedPayload || !validation?.valid) return;
    setRestoring(true);
    setSyncing();
    try {
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "restore",
          payload: parsedPayload,
          fileName: selectedFileName,
          allowCrossAccountImport: allowCrossAccount,
        }),
      });
      const data = (await res.json()) as {
        syncedAt?: string;
        message?: string;
        preRestoreBackup?: unknown;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Restore database gagal.");

      if (data.preRestoreBackup) {
        const blob = new Blob([JSON.stringify(data.preRestoreBackup, null, 2)], {
          type: "application/json",
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `pre-restore-otomatis-${new Date()
          .toISOString()
          .slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(a.href);
      }

      setSynced(data.syncedAt);
      showToast(
        "success",
        data.message || "Restore selesai! Backup otomatis sebelum restore turut diunduh."
      );
      setConfirmRestore(false);
      setValidation(null);
      setParsedPayload(null);
      setSelectedFileName("");
      await loadLogs();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Restore gagal.";
      setSyncFailed(msg);
      showToast("error", msg);
      setConfirmRestore(false);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <AppShell
      title="Backup & Restore"
      subtitle="Cadangkan database Lakebase Postgres ke JSON, Excel, atau Neon Object Storage"
      onRetrySync={loadLogs}
    >
      <div className="space-y-6">
        {/* Backup Section */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">
              Backup Database (JSON)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Format kanonik untuk pemulihan penuh (restore). Mencakup seluruh produk, kategori, satuan, nomor seri, transaksi, dan ledger.
            </p>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload("json")}
              className="touch-target mt-4 inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {downloading === "json" ? "Menyiapkan..." : "Unduh Backup (.JSON)"}
              </span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">
              Simpan ke Object Storage
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Unggah snapshot JSON langsung ke bucket privat Neon Object Storage dengan tautan unduh bertanda tangan (presigned URL).
            </p>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={handleCloudBackup}
              className="touch-target mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <CloudUpload className="h-4 w-4" aria-hidden="true" />
              <span>
                {downloading === "cloud" ? "Mengunggah..." : "Simpan ke Neon Storage"}
              </span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">
              Ekspor Laporan Excel (.XLSX)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Unduh file Excel multi-sheet untuk pemeriksaan stok, laporan ke pemilik toko, atau pengarsipan offline.
            </p>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload("xlsx")}
              className="touch-target mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>
                {downloading === "xlsx" ? "Menyiapkan..." : "Ekspor ke Excel (.XLSX)"}
              </span>
            </button>
          </div>
        </section>

        {/* Cloud Backups List */}
        {cloudBackups.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">
              Arsip di Neon Object Storage
            </h2>
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {cloudBackups.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {item.file_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {Math.max(1, Math.round(item.size_bytes / 1024))} KB ·{" "}
                      {formatDateTimeId(item.created_at)}
                    </p>
                  </div>
                  <a
                    href={item.presignedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Unduh Presigned</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Restore Section */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Restore Database</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Unggah file backup <code className="font-mono">.json</code>. Sistem akan memvalidasi skema, menampilkan pratinjau data, dan membuat cadangan otomatis sebelum mengganti data aktif (Mode: Replace All).
          </p>

          <div className="mt-4">
            <label
              htmlFor="restore-file"
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-blue-400 hover:bg-blue-50/40"
            >
              <Upload className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              <span>
                {selectedFileName
                  ? `File dipilih: ${selectedFileName}`
                  : "Pilih File Backup (.json)"}
              </span>
            </label>
            <input
              id="restore-file"
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </div>

          {parseError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {parseError}
            </div>
          )}

          {validation && (
            <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Pratinjau Hasil Validasi Backup
                  </p>
                  <p className="text-xs text-slate-500">
                    Skema: {validation.schemaVersion || "-"} · Pemilik backup:{" "}
                    {validation.backupOwnerEmail || "-"} · Dibuat:{" "}
                    {formatDateTimeId(validation.backupAt)}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    validation.valid
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {validation.valid ? "Valid" : "Tidak Valid"}
                </span>
              </div>

              {validation.errors.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-xs text-red-700">
                  {validation.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}

              {validation.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="font-semibold">Peringatan:</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {validation.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-white p-2.5">
                  <span className="text-slate-500">Barang</span>
                  <p className="font-bold text-slate-900 tabular-nums">
                    {formatNumber(validation.counts.products)}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <span className="text-slate-500">Kategori / Satuan</span>
                  <p className="font-bold text-slate-900 tabular-nums">
                    {validation.counts.categories} / {validation.counts.units}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <span className="text-slate-500">Masuk / Keluar</span>
                  <p className="font-bold text-slate-900 tabular-nums">
                    {validation.counts.stock_in} / {validation.counts.stock_out}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <span className="text-slate-500">Mutasi Ledger</span>
                  <p className="font-bold text-slate-900 tabular-nums">
                    {formatNumber(validation.counts.stock_movements)}
                  </p>
                </div>
              </div>

              {validation.valid && !validation.ownerMatch && (
                <label className="flex items-start gap-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={allowCrossAccount}
                    onChange={(e) => setAllowCrossAccount(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                  />
                  <span>
                    Saya mengerti file ini berasal dari sumber/toko berbeda dan tetap ingin memulihkan data ke toko saat ini.
                  </span>
                </label>
              )}

              {validation.valid && (
                <button
                  type="button"
                  disabled={!validation.ownerMatch && !allowCrossAccount}
                  onClick={() => setConfirmRestore(true)}
                  className="touch-target inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Jalankan Restore Database</span>
                </button>
              )}
            </div>
          )}
        </section>

        {/* Backup History */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">
            Riwayat Backup &amp; Restore
          </h2>
          {loading && logs.length === 0 ? (
            <div className="mt-3 h-24 animate-pulse rounded-xl bg-slate-100" />
          ) : logs.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              Belum ada aktivitas backup atau restore.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {log.file_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {log.event_type} · {log.record_summary} ·{" "}
                      {formatDateTimeId(log.created_at)}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    {log.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmRestore}
        title="Konfirmasi Restore Database (Replace All)"
        description="Seluruh data inventaris toko saat ini akan diganti dengan isi file backup. Sistem otomatis membuat backup sebelum restore sebagai pengaman."
        confirmLabel="Ya, Pulihkan Data"
        variant="danger"
        busy={restoring}
        onConfirm={handleRestore}
        onCancel={() => setConfirmRestore(false)}
      />
    </AppShell>
  );
}
