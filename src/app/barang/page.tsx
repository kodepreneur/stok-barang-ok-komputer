"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Camera, Plus, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import { ProductConditionBadge } from "@/components/ProductConditionBadge";
import { ProductImage } from "@/components/ProductImage";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatNumber } from "@/lib/client/format";
import { CategoryRecord, PRODUCT_CONDITIONS, ProductWithStock } from "@/lib/types/inventory";

function BarangContent() {
  const searchParams = useSearchParams();
  const { setSyncing, setSynced, setSyncFailed, authenticated } = useWorkspace();

  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [condition, setCondition] = useState("");
  const [stockStatus, setStockStatus] = useState(
    searchParams.get("stock_status") || ""
  );
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);

  const loadProducts = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set("q", query.trim());
      if (categoryId) qs.set("category_id", categoryId);
      if (condition) qs.set("condition", condition);
      if (stockStatus) qs.set("stock_status", stockStatus);

      const res = await fetch(`/api/products?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        products: ProductWithStock[];
        categories: CategoryRecord[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Gagal memuat data barang.");
      setProducts(json.products);
      setCategories(json.categories);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Sinkronisasi gagal");
    } finally {
      setLoading(false);
    }
  }, [authenticated, query, categoryId, condition, stockStatus, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProducts();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadProducts]);

  return (
    <AppShell
      title="Data Barang"
      subtitle="Kelola katalog produk toko komputer, spesifikasi, dan stok minimum"
      onRetrySync={loadProducts}
      headerAction={
        <Link
          href="/barang/tambah"
          className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 sm:text-sm"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Barang</span>
        </Link>
      }
    >
      {/* Search & Filters */}
      <search className="mb-5 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <label htmlFor="search-barang" className="sr-only">
                Cari barang berdasarkan nama, SKU, barcode, merek, atau model
              </label>
              <input
                id="search-barang"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari barang (nama, SKU, barcode, merek, model)..."
                className="touch-target w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Pindai barcode dengan kamera"
              title="Pindai Barcode"
              className="touch-target inline-flex items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-700 hover:bg-slate-100"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div>
            <label htmlFor="filter-kategori" className="sr-only">
              Filter kategori
            </label>
            <select
              id="filter-kategori"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="touch-target w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-kondisi" className="sr-only">
              Filter kondisi barang
            </label>
            <select
              id="filter-kondisi"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              className="touch-target w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">Semua Kondisi</option>
              {PRODUCT_CONDITIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-status-stok" className="sr-only">
              Filter status stok
            </label>
            <select
              id="filter-status-stok"
              value={stockStatus}
              onChange={(e) => setStockStatus(e.target.value)}
              className="touch-target w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">Semua Status Stok</option>
              <option value="safe">Stok Aman</option>
              <option value="low">Stok Menipis</option>
              <option value="out">Stok Habis</option>
            </select>
          </div>
        </div>
      </search>

      {/* Product List */}
      {loading && products.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Tidak ada barang yang sesuai
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Coba ubah kata kunci pencarian atau tambahkan barang baru ke katalog.
          </p>
          <Link
            href="/barang/tambah"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Barang</span>
          </Link>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <div
            tabIndex={0}
            role="region"
            aria-label="Daftar data barang"
            className="table-wrapper"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Barang / SKU</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Kategori</th>
                  <th className="hidden px-4 py-3 md:table-cell">Merek &amp; Model</th>
                  <th className="px-4 py-3 text-right">Stok Tersedia</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/barang/${p.id}`}
                        className="flex items-center gap-3"
                      >
                        <ProductImage
                          src={p.image_url}
                          alt={p.name}
                          className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 hover:text-[#2563EB]">
                            {p.name}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono">{p.sku}</span>
                            <ProductConditionBadge condition={p.condition} />
                            {p.track_serial_number && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-[#2563EB]">
                                Serial ({p.active_serial_count})
                              </span>
                            )}
                            {p.status === "Inactive" && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                                Nonaktif
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td className="hidden px-4 py-3 text-slate-600 sm:table-cell">
                      {p.category_name}
                    </td>
                    <td className="hidden px-4 py-3 text-slate-600 md:table-cell">
                      {[p.brand, p.model].filter(Boolean).join(" · ") || "-"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatNumber(p.current_stock)}
                      </span>{" "}
                      <span className="text-xs text-slate-500">{p.unit_name}</span>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        Min: {p.minimum_stock}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                          p.stock_status === "Stok Habis"
                            ? "bg-red-100 text-red-800"
                            : p.stock_status === "Stok Menipis"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {p.stock_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => setQuery(code)}
      />
    </AppShell>
  );
}

export default function BarangPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Memuat data barang...</div>}>
      <BarangContent />
    </Suspense>
  );
}
