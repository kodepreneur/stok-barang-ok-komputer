"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Edit, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ProductConditionBadge } from "@/components/ProductConditionBadge";
import { ProductImage } from "@/components/ProductImage";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatDateId,
  formatNumber,
  parseSpecificationsText,
} from "@/lib/client/format";
import {
  ProductSerialRecord,
  ProductWithStock,
  StockMovementRecord,
} from "@/lib/types/inventory";

export default function DetailBarangPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [product, setProduct] = useState<ProductWithStock | null>(null);
  const [serials, setSerials] = useState<ProductSerialRecord[]>([]);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!authenticated || !id) return;
    setSyncing();
    setLoading(true);
    try {
      const res = await fetch(`/api/products/${id}`, { cache: "no-store" });
      const data = (await res.json()) as {
        product: ProductWithStock;
        serials: ProductSerialRecord[];
        movements: StockMovementRecord[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Barang tidak ditemukan.");
      setProduct(data.product);
      setSerials(data.serials);
      setMovements(data.movements);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat barang.");
    } finally {
      setLoading(false);
    }
  }, [authenticated, id, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadDetail(), 0);
    return () => clearTimeout(t);
  }, [loadDetail]);

  const handleArchive = async () => {
    setBusy(true);
    setSyncing();
    try {
      const res = await fetch(`/api/products/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete" }),
      });
      const json = (await res.json()) as { syncedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal mengarsipkan barang.");
      setSynced(json.syncedAt);
      showToast("success", "Barang berhasil dihapus / diarsipkan.");
      router.push("/barang");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus barang.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setBusy(false);
      setConfirmArchive(false);
    }
  };

  const specs = parseSpecificationsText(product?.specifications ?? "");

  return (
    <AppShell
      title={product ? product.name : "Detail Barang"}
      subtitle={product ? `${product.sku} · ${product.category_name} · Kondisi: ${product.condition}` : ""}
      onRetrySync={loadDetail}
      headerAction={
        product && (
          <div className="flex items-center gap-2">
            <Link
              href={`/barang/${product.id}/edit`}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 sm:text-sm"
            >
              <Edit className="h-4 w-4" aria-hidden="true" />
              <span>Edit</span>
            </Link>
            <button
              type="button"
              onClick={() => setConfirmArchive(true)}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 sm:text-sm"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Hapus</span>
            </button>
          </div>
        )
      }
    >
      <div className="mb-4">
        <Link
          href="/barang"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Data Barang</span>
        </Link>
      </div>

      {loading ? (
        <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : !product ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          Barang tidak ditemukan.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Stock Summary */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Stok Tersedia</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {formatNumber(product.current_stock)}{" "}
                <span className="text-sm font-medium text-slate-500">
                  {product.unit_name}
                </span>
              </p>
              <span
                className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  product.stock_status === "Stok Habis"
                    ? "bg-red-100 text-red-800"
                    : product.stock_status === "Stok Menipis"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {product.stock_status}
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Stok Minimum</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {formatNumber(product.minimum_stock)}{" "}
                <span className="text-sm font-medium text-slate-500">
                  {product.unit_name}
                </span>
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Lokasi: {product.storage_location || "Belum diatur"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Identitas &amp; Garansi</p>
              <div className="mt-1 flex items-start gap-3">
                <ProductImage
                  src={product.image_url}
                  alt={product.name}
                  className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {[product.brand, product.model].filter(Boolean).join(" · ") || "-"}
                    </p>
                    <ProductConditionBadge condition={product.condition} />
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-500">
                    Barcode: {product.barcode || "-"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Garansi: {product.warranty_period || "-"}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Specs */}
          {(specs.length > 0 || product.description) && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-slate-900">
                Spesifikasi &amp; Keterangan
              </h2>
              {specs.length > 0 && (
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  {specs.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
                    >
                      <dt className="text-xs font-semibold text-slate-500">
                        {item.label}
                      </dt>
                      <dd className="mt-0.5 text-sm font-medium text-slate-900">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {product.description && (
                <p className="mt-3 text-sm text-slate-600">{product.description}</p>
              )}
            </section>
          )}

          {/* Serial Numbers */}
          {product.track_serial_number && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Daftar Nomor Seri ({serials.length})
                </h2>
                <span className="text-xs font-medium text-slate-500">
                  Aktif di stok: {product.active_serial_count}
                </span>
              </div>

              {serials.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  Belum ada nomor seri yang tercatat untuk barang ini.
                </p>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Daftar nomor seri produk"
                  className="table-wrapper mt-3"
                >
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <th className="py-2 pr-3">Nomor Seri</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {serials.map((sn) => (
                        <tr key={sn.id}>
                          <td className="py-2 pr-3 font-mono text-xs font-semibold text-slate-900">
                            {sn.serial_number}
                          </td>
                          <td className="py-2 pr-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                sn.status === "IN_STOCK"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : sn.status === "RETURNED"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {sn.status === "IN_STOCK"
                                ? "Tersedia"
                                : sn.status === "RETURNED"
                                ? "Dikembalikan"
                                : "Terjual / Keluar"}
                            </span>
                          </td>
                          <td className="py-2 text-xs text-slate-500">
                            {sn.notes || "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Product Movement History */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">
              Riwayat Mutasi Barang
            </h2>
            {movements.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Belum ada riwayat mutasi untuk barang ini.
              </p>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Riwayat mutasi barang"
                className="table-wrapper mt-3"
              >
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2 pr-3">Tanggal</th>
                      <th className="py-2 pr-3">Referensi</th>
                      <th className="py-2 pr-3">Keterangan</th>
                      <th className="py-2 pr-3 text-right">Masuk</th>
                      <th className="py-2 pr-3 text-right">Keluar</th>
                      <th className="py-2 text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 pr-3 text-xs text-slate-600 tabular-nums">
                          {formatDateId(m.transaction_date)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs text-slate-700">
                          {m.reference_number}
                        </td>
                        <td className="py-2 pr-3 text-xs text-slate-600">
                          {m.notes}
                        </td>
                        <td className="py-2 pr-3 text-right font-semibold text-emerald-700 tabular-nums">
                          {m.quantity_in > 0 ? `+${m.quantity_in}` : "-"}
                        </td>
                        <td className="py-2 pr-3 text-right font-semibold text-red-700 tabular-nums">
                          {m.quantity_out > 0 ? `-${m.quantity_out}` : "-"}
                        </td>
                        <td className="py-2 text-right font-bold text-slate-900 tabular-nums">
                          {formatNumber(m.balance_after)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmArchive}
        title="Hapus / Arsipkan Barang?"
        description="Barang yang diarsipkan tidak akan muncul di pilihan transaksi baru, namun riwayat stok historis tetap terjaga."
        confirmLabel="Ya, Arsipkan"
        variant="danger"
        busy={busy}
        onConfirm={handleArchive}
        onCancel={() => setConfirmArchive(false)}
      />
    </AppShell>
  );
}
