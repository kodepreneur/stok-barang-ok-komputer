"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ProductConditionBadge } from "@/components/ProductConditionBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { ProductWithStock } from "@/lib/types/inventory";

const DRAFT_STORAGE_KEY = "stok_draft_incoming_v1";

interface DraftItem {
  product_id: string;
  quantity: string;
  unit_cost: string;
  serial_text: string;
  notes: string;
}

export default function TambahBarangMasukPage() {
  const router = useRouter();
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [productQuery, setProductQuery] = useState("");
  const [transactionDate, setTransactionDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [supplierName, setSupplierName] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerTarget, setScannerTarget] = useState<{
    mode: "search" | "serial";
    idx?: number;
  } | null>(null);

  useEffect(() => {
    if (!authenticated) return;
    fetch("/api/products?status=Active", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { products?: ProductWithStock[] }) => {
        setProducts(d.products ?? []);
      });
  }, [authenticated]);

  // Restore local draft if available
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as {
            transactionDate?: string;
            supplierName?: string;
            referenceNumber?: string;
            notes?: string;
            items?: DraftItem[];
          };
          if (parsed.transactionDate) setTransactionDate(parsed.transactionDate);
          if (parsed.supplierName) setSupplierName(parsed.supplierName);
          if (parsed.referenceNumber) setReferenceNumber(parsed.referenceNumber);
          if (parsed.notes) setNotes(parsed.notes);
          if (Array.isArray(parsed.items)) setItems(parsed.items);
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // Auto-save draft locally
  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          transactionDate,
          supplierName,
          referenceNumber,
          notes,
          items,
        })
      );
    } catch {
      // ignore
    }
  }, [transactionDate, supplierName, referenceNumber, notes, items]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const filteredPickerProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.model.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [products, productQuery]);

  const addProductRow = (productId: string) => {
    if (items.some((i) => i.product_id === productId)) {
      showToast("info", "Barang sudah ada di daftar transaksi.");
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        product_id: productId,
        quantity: "1",
        unit_cost: "",
        serial_text: "",
        notes: "",
      },
    ]);
    setProductQuery("");
  };

  const validateBeforeConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (items.length === 0) {
      setErrorMsg("Tambahkan minimal 1 barang ke transaksi.");
      return;
    }
    for (const item of items) {
      const prod = productMap.get(item.product_id);
      const qty = Number.parseInt(item.quantity, 10);
      if (!Number.isInteger(qty) || qty <= 0) {
        setErrorMsg(`Jumlah untuk "${prod?.name ?? "barang"}" harus lebih dari 0.`);
        return;
      }
      if (prod?.track_serial_number) {
        const serials = item.serial_text
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (serials.length !== qty) {
          setErrorMsg(
            `Barang "${prod.name}" wajib memiliki ${qty} nomor seri (pisahkan dengan baris baru atau koma).`
          );
          return;
        }
      }
    }
    setConfirmOpen(true);
  };

  const submitTransaction = async () => {
    setSubmitting(true);
    setSyncing();
    setErrorMsg(null);
    try {
      const payload = {
        transaction_date: transactionDate,
        supplier_name: supplierName.trim(),
        reference_number: referenceNumber.trim(),
        notes: notes.trim(),
        idempotency_key: idempotencyKey,
        items: items.map((item) => ({
          product_id: item.product_id,
          quantity: Number.parseInt(item.quantity, 10),
          unit_cost: Number.parseFloat(item.unit_cost || "0") || 0,
          serial_numbers: item.serial_text
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean),
          notes: item.notes.trim(),
        })),
      };

      const res = await fetch("/api/stock-in", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        syncedAt?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan transaksi masuk.");

      localStorage.removeItem(DRAFT_STORAGE_KEY);
      setSynced(data.syncedAt);
      showToast("success", "Transaksi barang masuk berhasil disimpan ke spreadsheet.");
      router.push("/barang-masuk");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan transaksi.";
      setErrorMsg(msg);
      setSyncFailed(msg);
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const totalQty = items.reduce(
    (sum, i) => sum + (Number.parseInt(i.quantity || "0", 10) || 0),
    0
  );

  return (
    <AppShell
      title="Tambah Barang Masuk"
      subtitle="Draft tersimpan otomatis di perangkat sebelum dikirim ke server"
    >
      <form onSubmit={validateBeforeConfirm} className="space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {errorMsg}
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">Informasi Penerimaan</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="in-date" className="block text-xs font-semibold text-slate-700">
                Tanggal Transaksi <span className="text-red-600">*</span>
              </label>
              <input
                id="in-date"
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="in-supplier" className="block text-xs font-semibold text-slate-700">
                Supplier / Sumber Barang
              </label>
              <input
                id="in-supplier"
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Contoh: PT Distribusi Jaya"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="in-ref" className="block text-xs font-semibold text-slate-700">
                No. Faktur / Surat Jalan
              </label>
              <input
                id="in-ref"
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="Contoh: SJ-2026-0091"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="in-notes" className="block text-xs font-semibold text-slate-700">
                Catatan Transaksi
              </label>
              <input
                id="in-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opsional, misal: stok awal atau restock mingguan"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>
          </div>
        </section>

        {/* Product Picker */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">Pilih Barang</h2>
          <div className="mt-3 flex gap-2">
            <label htmlFor="picker-in" className="sr-only">
              Cari barang untuk ditambahkan
            </label>
            <input
              id="picker-in"
              type="search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder="Cari nama barang, SKU, barcode, merek..."
              className="touch-target min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
            <button
              type="button"
              onClick={() => setScannerTarget({ mode: "search" })}
              aria-label="Pindai barcode barang"
              className="touch-target rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-700 hover:bg-slate-100"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {filteredPickerProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addProductRow(p.id)}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left hover:border-blue-300 hover:bg-blue-50/50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {p.name}
                    </p>
                    <ProductConditionBadge condition={p.condition} className="shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {p.sku} · Stok saat ini:{" "}
                    <strong className="tabular-nums">
                      {p.current_stock} {p.unit_name}
                    </strong>
                  </p>
                </div>
                <Plus className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* Selected Items */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Daftar Barang Masuk ({items.length})
            </h2>
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              Total unit: {totalQty}
            </span>
          </div>

          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              Pilih barang di atas untuk mulai mengisi jumlah masuk.
            </div>
          ) : (
            items.map((item, idx) => {
              const prod = productMap.get(item.product_id);
              const serialCount = item.serial_text
                .split(/[\n,;]+/)
                .map((s) => s.trim())
                .filter(Boolean).length;

              return (
                <div
                  key={item.product_id}
                  className="rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900">
                          {prod?.name ?? "Barang"}
                        </p>
                        {prod && <ProductConditionBadge condition={prod.condition} />}
                      </div>
                      <p className="text-xs text-slate-500">
                        {prod?.sku} · Stok tersedia:{" "}
                        <strong className="tabular-nums">
                          {prod?.current_stock ?? 0} {prod?.unit_name ?? "Pcs"}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Hapus baris barang"
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`qty-${idx}`}
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Jumlah Masuk ({prod?.unit_name ?? "Unit"}){" "}
                        <span className="text-red-600">*</span>
                      </label>
                      <input
                        id={`qty-${idx}`}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        required
                        value={item.quantity}
                        onChange={(e) => {
                          const val = e.target.value.replace(/[^0-9]/g, "");
                          setItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, quantity: val } : row
                            )
                          );
                        }}
                        className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 tabular-nums"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`cost-${idx}`}
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Harga Beli Satuan (Opsional)
                      </label>
                      <input
                        id={`cost-${idx}`}
                        type="text"
                        inputMode="numeric"
                        value={item.unit_cost}
                        onChange={(e) => {
                          const val = e.target.value.replace(/[^0-9]/g, "");
                          setItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, unit_cost: val } : row
                            )
                          );
                        }}
                        placeholder="0"
                        className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
                      />
                    </div>

                    {prod?.track_serial_number && (
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor={`sn-${idx}`}
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Nomor Seri ({serialCount}/{item.quantity || 0} terisi){" "}
                            <span className="text-red-600">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setScannerTarget({ mode: "serial", idx })}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                          >
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Pindai Serial</span>
                          </button>
                        </div>
                        <textarea
                          id={`sn-${idx}`}
                          rows={2}
                          value={item.serial_text}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, serial_text: e.target.value }
                                  : row
                              )
                            )
                          }
                          placeholder="Masukkan 1 nomor seri per baris atau pisahkan dengan koma"
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>

        <div className="flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            onClick={() => router.back()}
            className="touch-target rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="touch-target rounded-xl bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            Simpan Barang Masuk
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title="Konfirmasi Simpan Barang Masuk"
        description={`Simpan ${items.length} jenis barang dengan total ${totalQty} unit masuk ke buku besar stok?`}
        confirmLabel="Ya, Simpan Transaksi"
        busy={submitting}
        onConfirm={submitTransaction}
        onCancel={() => setConfirmOpen(false)}
      />

      <BarcodeScannerModal
        open={Boolean(scannerTarget)}
        onClose={() => setScannerTarget(null)}
        title={
          scannerTarget?.mode === "serial"
            ? "Pindai Nomor Seri"
            : "Pindai Barcode Barang"
        }
        onDetected={(code) => {
          if (scannerTarget?.mode === "search") {
            const match = products.find(
              (p) =>
                p.barcode.toLowerCase() === code.toLowerCase() ||
                p.sku.toLowerCase() === code.toLowerCase()
            );
            if (match) {
              addProductRow(match.id);
            } else {
              setProductQuery(code);
            }
          } else if (
            scannerTarget?.mode === "serial" &&
            scannerTarget.idx !== undefined
          ) {
            const targetIdx = scannerTarget.idx;
            setItems((prev) =>
              prev.map((row, i) =>
                i === targetIdx
                  ? {
                      ...row,
                      serial_text: row.serial_text
                        ? `${row.serial_text}\n${code}`
                        : code,
                    }
                  : row
              )
            );
          }
        }}
      />
    </AppShell>
  );
}
