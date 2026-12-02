"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDateId } from "@/lib/client/format";
import { StockOpnameRecord } from "@/lib/types/inventory";

interface OpnameSessionView extends StockOpnameRecord {
  item_count: number;
  discrepancy_count: number;
}

export default function StokOpnamePage() {
  const { authenticated, setSyncing, setSynced, setSyncFailed } = useWorkspace();
  const [sessions, setSessions] = useState<OpnameSessionView[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSessions = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const res = await fetch("/api/opname", { cache: "no-store" });
      const data = (await res.json()) as {
        sessions: OpnameSessionView[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat sesi opname.");
      setSessions(data.sessions);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, [authenticated, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadSessions(), 0);
    return () => clearTimeout(t);
  }, [loadSessions]);

  const statusBadge = (status: StockOpnameRecord["status"]) => {
    if (status === "Finalized") return "bg-emerald-100 text-emerald-800";
    if (status === "Cancelled") return "bg-red-100 text-red-800";
    if (status === "In Progress") return "bg-blue-100 text-blue-800";
    return "bg-amber-100 text-amber-800";
  };

  const statusLabel = (status: StockOpnameRecord["status"]) => {
    if (status === "Finalized") return "Selesai (Finalized)";
    if (status === "Cancelled") return "Dibatalkan";
    if (status === "In Progress") return "Sedang Dihitung";
    return "Draft";
  };

  return (
    <AppShell
      title="Stok Opname"
      subtitle="Bandingkan stok sistem dengan stok fisik dan catat penyesuaian"
      onRetrySync={loadSessions}
      headerAction={
        <Link
          href="/stok-opname/buat"
          className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 sm:text-sm"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Buat Stok Opname</span>
        </Link>
      }
    >
      {loading && sessions.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Belum ada sesi stok opname
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Buat sesi stok opname untuk memverifikasi kecocokan jumlah fisik barang di toko.
          </p>
          <Link
            href="/stok-opname/buat"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Buat Stok Opname</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((op) => (
            <Link
              key={op.id}
              href={`/stok-opname/${op.id}`}
              className="block rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-300 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {op.opname_number}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge(
                        op.status
                      )}`}
                    >
                      {statusLabel(op.status)}
                    </span>
                  </div>
                  <h2 className="mt-1 text-base font-bold text-slate-900">
                    {op.opname_name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Tanggal: {formatDateId(op.opname_date)} · Cakupan:{" "}
                    {op.scope_type === "ALL" ? "Semua Barang Aktif" : "Kategori Terpilih"}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-sm font-bold text-slate-900 tabular-nums">
                    {op.item_count} barang
                  </p>
                  <p
                    className={`text-xs font-semibold tabular-nums ${
                      op.discrepancy_count > 0 ? "text-amber-700" : "text-emerald-700"
                    }`}
                  >
                    {op.discrepancy_count > 0
                      ? `${op.discrepancy_count} selisih ditemukan`
                      : "Semua sesuai"}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
