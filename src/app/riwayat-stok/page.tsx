"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDateId, formatNumber } from "@/lib/client/format";
import { StockMovementRecord } from "@/lib/types/inventory";

interface MovementView extends StockMovementRecord {
  product_name: string;
  product_sku: string;
  unit_name: string;
}

export default function RiwayatStokPage() {
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [movements, setMovements] = useState<MovementView[]>([]);
  const [query, setQuery] = useState("");
  const [movementType, setMovementType] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reconciling, setReconciling] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        page_size: "25",
      });
      if (query.trim()) qs.set("q", query.trim());
      if (movementType) qs.set("movement_type", movementType);

      const res = await fetch(`/api/ledger?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        movements: MovementView[];
        total: number;
        totalPages: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat riwayat stok.");
      setMovements(data.movements);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, [authenticated, page, query, movementType, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadLedger(), 160);
    return () => clearTimeout(t);
  }, [loadLedger]);

  const handleReconcile = async () => {
    setReconciling(true);
    setSyncing();
    try {
      const res = await fetch("/api/ledger", { method: "POST" });
      const data = (await res.json()) as {
        syncedAt?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal rekonsiliasi.");
      setSynced(data.syncedAt);
      showToast("success", data.message || "Rekonsiliasi saldo selesai.");
      await loadLedger();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal rekonsiliasi.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setReconciling(false);
    }
  };

  const typeBadge = (t: StockMovementRecord["movement_type"]) => {
    switch (t) {
      case "IN":
        return "bg-emerald-100 text-emerald-800";
      case "OUT":
        return "bg-blue-100 text-blue-800";
      case "OPNAME_ADJUSTMENT":
        return "bg-amber-100 text-amber-800";
      case "REVERSAL":
        return "bg-red-100 text-red-800";
      default:
        return "bg-slate-100 text-slate-700";
    }
  };

  return (
    <AppShell
      title="Riwayat Stok"
      subtitle={`Buku besar mutasi stok (${formatNumber(total)} catatan)`}
      onRetrySync={loadLedger}
      headerAction={
        <button
          type="button"
          disabled={reconciling}
          onClick={handleReconcile}
          className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
        >
          <RefreshCw
            className={`h-4 w-4 ${reconciling ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Rekonsiliasi Saldo</span>
        </button>
      }
    >
      <search className="mb-4 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[1.5fr_1fr]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="ledger-search" className="sr-only">
            Cari mutasi stok
          </label>
          <input
            id="ledger-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Cari barang, SKU, nomor transaksi, atau catatan..."
            className="touch-target w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900"
          />
        </div>
        <div>
          <label htmlFor="ledger-type" className="sr-only">
            Filter tipe mutasi
          </label>
          <select
            id="ledger-type"
            value={movementType}
            onChange={(e) => {
              setMovementType(e.target.value);
              setPage(1);
            }}
            className="touch-target w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="">Semua Tipe Mutasi</option>
            <option value="IN">Barang Masuk (IN)</option>
            <option value="OUT">Barang Keluar (OUT)</option>
            <option value="OPNAME_ADJUSTMENT">Penyesuaian Opname</option>
            <option value="REVERSAL">Pembatalan (REVERSAL)</option>
          </select>
        </div>
      </search>

      <div className="rounded-2xl border border-slate-200 bg-white">
        {loading && movements.length === 0 ? (
          <div className="h-52 animate-pulse rounded-2xl bg-white" />
        ) : movements.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada catatan mutasi stok.
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel buku besar mutasi stok"
            className="table-wrapper"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Barang</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3">Referensi</th>
                  <th className="px-4 py-3 text-right">Masuk</th>
                  <th className="px-4 py-3 text-right">Keluar</th>
                  <th className="px-4 py-3 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600 tabular-nums">
                      {formatDateId(m.transaction_date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{m.product_name}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {m.product_sku}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${typeBadge(
                          m.movement_type
                        )}`}
                      >
                        {m.movement_type}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-medium text-slate-800">
                        {m.reference_number}
                      </p>
                      <p className="text-xs text-slate-500">{m.notes}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                      {m.quantity_in > 0 ? `+${formatNumber(m.quantity_in)}` : "-"}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-red-700 tabular-nums">
                      {m.quantity_out > 0 ? `-${formatNumber(m.quantity_out)}` : "-"}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                      {formatNumber(m.balance_after)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Halaman {page} dari {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="touch-target rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="touch-target rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
