"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ProductConditionBadge } from "@/components/ProductConditionBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { OutgoingType, ProductWithStock } from "@/lib/types/inventory";

const DRAFT_OUT_KEY = "stok_draft_outgoing_v1";

interface DraftOutItem {
  product_id: string;
  quantity: string;
  selected_serials: string[];
  notes: string;
}

const OUTGOING_TYPES: OutgoingType[] = [
  "Penjualan",
  "Pemakaian",
  "Barang Rusak",
  "Retur Supplier",
  "Lainnya",
];

export default function TambahBarangKeluarPage() {
  const router = useRouter();
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [availableSerials, setAvailableSerials] = useState<Record<string, string[]>>({});
  const [allowNegative, setAllowNegative] = useState(false);

  const [productQuery, setProductQuery] = useState("");
  const [transactionDate, setTransactionDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [outgoingType, setOutgoingType] = useState<OutgoingType>("Penjualan");
  const [recipient, setRecipient] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftOutItem[]>([]);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!authenticated) return;
    Promise.all([
      fetch("/api/products?status=Active", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/stock-out", { cache: "no-store" }).then((r) => r.json()),
    ]).then(([prodData, outData]) => {
      setProducts(prodData.products ?? []);
      setAllowNegative(Boolean(prodData.config?.allow_negative_stock));
      setAvailableSerials(outData.availableSerials ?? {});
    });
  }, [authenticated]);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = localStorage.getItem(DRAFT_OUT_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as {
            transactionDate?: string;
            outgoingType?: OutgoingType;
            recipient?: string;
            referenceNumber?: string;
            notes?: string;
            items?: DraftOutItem[];
          };
          if (parsed.transactionDate) setTransactionDate(parsed.transactionDate);
          if (parsed.outgoingType) setOutgoingType(parsed.outgoingType);
          if (parsed.recipient) setRecipient(parsed.recipient);
          if (parsed.referenceNumber) setReferenceNumber(parsed.referenceNumber);
          if (parsed.notes) setNotes(parsed.notes);
          if (Array.isArray(parsed.items)) setItems(parsed.items);
        }
      } catch {
        // ignore
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_OUT_KEY,
        JSON.stringify({
          transactionDate,
          outgoingType,
          recipient,
          referenceNumber,
          notes,
          items,
        })
      );
    } catch {
      // ignore
    }
  }, [transactionDate, outgoingType, recipient, referenceNumber, notes, items]);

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
        selected_serials: [],
        notes: "",
      },
    ]);
    setProductQuery("");
  };

  const toggleSerial = (idx: number, sn: string) => {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const exists = row.selected_serials.includes(sn);
        const nextSerials = exists
          ? row.selected_serials.filter((s) => s !== sn)
          : [...row.selected_serials, sn];
        return {
          ...row,
          selected_serials: nextSerials,
          quantity: String(Math.max(1, nextSerials.length || Number(row.quantity) || 1)),
        };
      })
    );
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
        setErrorMsg(`Jumlah keluar untuk "${prod?.name ?? "barang"}" harus lebih dari 0.`);
        return;
      }
      if (prod && !allowNegative && prod.current_stock < qty) {
        setErrorMsg(
          `Stok "${prod.name}" tidak mencukupi. Tersedia ${prod.current_stock}, diminta ${qty}.`
        );
        return;
      }
      if (prod?.track_serial_number && item.selected_serials.length !== qty) {
        setErrorMsg(
          `Pilih tepat ${qty} nomor seri untuk "${prod.name}" (terpilih ${item.selected_serials.length}).`
        );
        return;
      }
    }
    setConfirmOpen(true);
  };

  const submitTransaction = async () => {
    setSubmitting(true);
    setSyncing();
    setErrorMsg(null);
    try {
      const res = await fetch("/api/stock-out", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          transaction_date: transactionDate,
          outgoing_type: outgoingType,
          recipient: recipient.trim(),
          reference_number: referenceNumber.trim(),
          notes: notes.trim(),
          idempotency_key: idempotencyKey,
          items: items.map((item) => ({
            product_id: item.product_id,
            quantity: Number.parseInt(item.quantity, 10),
            serial_numbers: item.selected_serials,
            notes: item.notes.trim(),
          })),
        }),
      });
      const data = (await res.json()) as {
        syncedAt?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan barang keluar.");

      localStorage.removeItem(DRAFT_OUT_KEY);
      setSynced(data.syncedAt);
      showToast("success", "Transaksi barang keluar berhasil disimpan.");
      router.push("/barang-keluar");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan.";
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
      title="Tambah Barang Keluar"
      subtitle="Catat pengeluaran stok dengan validasi ketersediaan saldo"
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
          <h2 className="text-sm font-bold text-slate-900">Informasi Pengeluaran</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="out-date" className="block text-xs font-semibold text-slate-700">
                Tanggal Transaksi <span className="text-red-600">*</span>
              </label>
              <input
                id="out-date"
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="out-type" className="block text-xs font-semibold text-slate-700">
                Jenis Pengeluaran <span className="text-red-600">*</span>
              </label>
              <select
                id="out-type"
                value={outgoingType}
                onChange={(e) => setOutgoingType(e.target.value as OutgoingType)}
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                {OUTGOING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="out-recipient" className="block text-xs font-semibold text-slate-700">
                Penerima / Pelanggan
              </label>
              <input
                id="out-recipient"
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Nama pelanggan, teknisi, atau tujuan"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="out-ref" className="block text-xs font-semibold text-slate-700">
                Nomor Referensi / Nota
              </label>
              <input
                id="out-ref"
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="Contoh: NOTA-2026-120"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="out-notes" className="block text-xs font-semibold text-slate-700">
                Catatan
              </label>
              <input
                id="out-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Keterangan tambahan..."
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>
          </div>
        </section>

        {/* Picker */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">Pilih Barang</h2>
          <div className="mt-3 flex gap-2">
            <label htmlFor="picker-out" className="sr-only">
              Cari barang
            </label>
            <input
              id="picker-out"
              type="search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder="Cari nama barang, SKU, barcode, merek..."
              className="touch-target min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Pindai barcode"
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
                disabled={!allowNegative && p.current_stock <= 0}
                onClick={() => addProductRow(p.id)}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left hover:border-blue-300 hover:bg-blue-50/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {p.name}
                    </p>
                    <ProductConditionBadge condition={p.condition} className="shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {p.sku} · Tersedia:{" "}
                    <strong
                      className={`tabular-nums ${
                        p.current_stock <= 0 ? "text-red-600" : "text-slate-900"
                      }`}
                    >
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
              Daftar Barang Keluar ({items.length})
            </h2>
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              Total unit: {totalQty}
            </span>
          </div>

          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              Pilih barang di atas untuk mulai mengisi pengeluaran stok.
            </div>
          ) : (
            items.map((item, idx) => {
              const prod = productMap.get(item.product_id);
              const serialOptions = availableSerials[item.product_id] ?? [];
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
                        <strong className="tabular-nums text-slate-900">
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

                  <div className="mt-3 space-y-3">
                    <div className="max-w-xs">
                      <label
                        htmlFor={`out-qty-${idx}`}
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Jumlah Keluar ({prod?.unit_name ?? "Unit"}){" "}
                        <span className="text-red-600">*</span>
                      </label>
                      <input
                        id={`out-qty-${idx}`}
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

                    {prod?.track_serial_number && (
                      <div>
                        <p className="text-xs font-semibold text-slate-700">
                          Pilih Nomor Seri ({item.selected_serials.length}/
                          {item.quantity || 0} terpilih)
                        </p>
                        {serialOptions.length === 0 ? (
                          <p className="mt-1 text-xs text-red-600">
                            Tidak ada nomor seri tersedia di stok.
                          </p>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {serialOptions.map((sn) => {
                              const checked = item.selected_serials.includes(sn);
                              return (
                                <label
                                  key={sn}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs ${
                                    checked
                                      ? "border-[#2563EB] bg-blue-50 font-semibold text-[#2563EB]"
                                      : "border-slate-200 bg-slate-50 text-slate-700"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSerial(idx, sn)}
                                    className="h-3.5 w-3.5 accent-[#2563EB]"
                                  />
                                  <span>{sn}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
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
            Simpan Barang Keluar
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title="Konfirmasi Simpan Barang Keluar"
        description={`Catat ${items.length} jenis barang keluar (total ${totalQty} unit) untuk ${outgoingType}?`}
        confirmLabel="Ya, Simpan Transaksi"
        busy={submitting}
        onConfirm={submitTransaction}
        onCancel={() => setConfirmOpen(false)}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          const match = products.find(
            (p) =>
              p.barcode.toLowerCase() === code.toLowerCase() ||
              p.sku.toLowerCase() === code.toLowerCase()
          );
          if (match) addProductRow(match.id);
          else setProductQuery(code);
        }}
      />
    </AppShell>
  );
}
