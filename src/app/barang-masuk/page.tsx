"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Printer, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatDateId, formatNumber } from "@/lib/client/format";
import { StockInItemRecord, StockInRecord } from "@/lib/types/inventory";

interface StockInItemView extends StockInItemRecord {
  product_name: string;
  product_sku: string;
  unit_name: string;
}

interface StockInView extends StockInRecord {
  items: StockInItemView[];
  total_quantity: number;
}

export default function BarangMasukPage() {
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();
  const [transactions, setTransactions] = useState<StockInView[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<StockInView | null>(null);
  const [reversing, setReversing] = useState(false);

  const loadData = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const res = await fetch("/api/stock-in", { cache: "no-store" });
      const data = (await res.json()) as {
        transactions: StockInView[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat barang masuk.");
      setTransactions(data.transactions);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, [authenticated, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadData(), 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const handleReverse = async () => {
    if (!reverseTarget) return;
    setReversing(true);
    setSyncing();
    try {
      const res = await fetch(`/api/stock-in/${reverseTarget.id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Pembatalan oleh pengguna" }),
      });
      const data = (await res.json()) as { syncedAt?: string; error?: string; message?: string };
      if (!res.ok) throw new Error(data.error || "Gagal membatalkan transaksi.");
      setSynced(data.syncedAt);
      showToast("success", data.message || "Transaksi dibatalkan via jurnal reversal.");
      setReverseTarget(null);
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal membatalkan.";
      setSyncFailed(msg);
      showToast("error", msg);
      setReverseTarget(null);
    } finally {
      setReversing(false);
    }
  };

  return (
    <AppShell
      title="Barang Masuk"
      subtitle="Riwayat penerimaan stok dari supplier, stok awal, dan retur pelanggan"
      onRetrySync={loadData}
      headerAction={
        <Link
          href="/barang-masuk/tambah"
          className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 sm:text-sm"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Barang Masuk</span>
        </Link>
      }
    >
      {loading && transactions.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : transactions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Belum ada transaksi barang masuk
          </p>
          <Link
            href="/barang-masuk/tambah"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Barang Masuk</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {transactions.map((tx) => {
            const isExpanded = expandedId === tx.id;
            return (
              <article
                key={tx.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {tx.transaction_number}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          tx.status === "REVERSED"
                            ? "bg-red-100 text-red-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {tx.status === "REVERSED" ? "Dibatalkan (Reversal)" : "Tercatat"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDateId(tx.transaction_date)} ·{" "}
                      {tx.supplier_name || "Sumber tidak diisi"}
                      {tx.reference_number ? ` · Ref: ${tx.reference_number}` : ""}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-base font-bold text-emerald-700 tabular-nums">
                      +{formatNumber(tx.total_quantity)} unit
                    </p>
                    <p className="text-xs text-slate-500">
                      {tx.items.length} jenis barang
                    </p>
                  </div>
                </div>

                <div className="no-print mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : tx.id)}
                    className="touch-target rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {isExpanded ? "Tutup Rincian" : "Lihat Rincian"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedId(tx.id);
                      setTimeout(() => window.print(), 100);
                    }}
                    className="touch-target inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cetak</span>
                  </button>
                  {tx.status !== "REVERSED" && (
                    <button
                      type="button"
                      onClick={() => setReverseTarget(tx)}
                      className="touch-target ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Batalkan (Reversal)</span>
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    {tx.notes && (
                      <p className="mb-2.5 text-xs text-slate-600">
                        <strong>Catatan:</strong> {tx.notes}
                      </p>
                    )}
                    <ul className="divide-y divide-slate-200 text-xs">
                      {tx.items.map((item) => {
                        let serials: string[] = [];
                        try {
                          serials = JSON.parse(item.serial_numbers || "[]") as string[];
                        } catch {
                          serials = [];
                        }
                        return (
                          <li key={item.id} className="py-2">
                            <div className="flex justify-between gap-2 font-semibold text-slate-900">
                              <span>
                                {item.product_name}{" "}
                                <span className="font-mono text-slate-500">
                                  ({item.product_sku})
                                </span>
                              </span>
                              <span className="tabular-nums">
                                +{item.quantity} {item.unit_name}
                              </span>
                            </div>
                            {item.unit_cost > 0 && (
                              <p className="text-slate-500 tabular-nums">
                                Harga satuan: {formatCurrency(item.unit_cost)}
                              </p>
                            )}
                            {serials.length > 0 && (
                              <p className="mt-1 font-mono text-[11px] text-slate-600">
                                Nomor Seri: {serials.join(", ")}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        title="Batalkan Transaksi Barang Masuk?"
        description={`Transaksi ${reverseTarget?.transaction_number ?? ""} akan dibatalkan dengan membuat catatan pembalik (reversal) di riwayat stok. Riwayat asli tetap tersimpan untuk audit.`}
        confirmLabel="Ya, Buat Reversal"
        variant="danger"
        busy={reversing}
        onConfirm={handleReverse}
        onCancel={() => setReverseTarget(null)}
      />
    </AppShell>
  );
}
