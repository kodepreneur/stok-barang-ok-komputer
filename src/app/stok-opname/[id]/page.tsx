"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Save } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ProductConditionBadge } from "@/components/ProductConditionBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDateId, formatDateTimeId, formatNumber } from "@/lib/client/format";
import { ProductCondition, StockOpnameItemRecord, StockOpnameRecord } from "@/lib/types/inventory";

interface OpnameItemView extends StockOpnameItemRecord {
  product_name: string;
  product_sku: string;
  product_condition?: ProductCondition;
  category_name: string;
  unit_name: string;
  track_serial_number: boolean;
}

export default function DetailStokOpnamePage() {
  const { id } = useParams<{ id: string }>();
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [opname, setOpname] = useState<StockOpnameRecord | null>(null);
  const [items, setItems] = useState<OpnameItemView[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!authenticated || !id) return;
    setSyncing();
    setLoading(true);
    try {
      const res = await fetch(`/api/opname/${id}`, { cache: "no-store" });
      const data = (await res.json()) as {
        opname: StockOpnameRecord;
        items: OpnameItemView[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Sesi opname tidak ditemukan.");
      setOpname(data.opname);
      setItems(data.items);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat opname.");
    } finally {
      setLoading(false);
    }
  }, [authenticated, id, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadDetail(), 0);
    return () => clearTimeout(t);
  }, [loadDetail]);

  const isLocked = opname?.status === "Finalized" || opname?.status === "Cancelled";

  const updateItemField = (
    productId: string,
    patch: Partial<Pick<OpnameItemView, "physical_quantity" | "notes" | "counted_serials">>
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.product_id !== productId) return item;
        const phys =
          patch.physical_quantity !== undefined
            ? patch.physical_quantity
            : item.physical_quantity;
        return {
          ...item,
          ...patch,
          physical_quantity: phys,
          difference: phys - item.system_quantity,
        };
      })
    );
  };

  const saveDraft = async (): Promise<boolean> => {
    if (!opname || isLocked) return false;
    setSaving(true);
    setSyncing();
    try {
      const res = await fetch(`/api/opname/${opname.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "In Progress",
          items: items.map((item) => ({
            product_id: item.product_id,
            physical_quantity: item.physical_quantity,
            counted_serials: (() => {
              try {
                return JSON.parse(item.counted_serials || "[]") as string[];
              } catch {
                return [];
              }
            })(),
            notes: item.notes,
          })),
        }),
      });
      const json = (await res.json()) as { syncedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan draft opname.");
      setSynced(json.syncedAt);
      showToast("success", "Draft stok opname berhasil disimpan.");
      await loadDetail();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan draft.";
      setSyncFailed(msg);
      showToast("error", msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async () => {
    if (!opname) return;
    // Save latest counts before finalizing
    const saved = await saveDraft();
    if (!saved) {
      setConfirmFinalize(false);
      return;
    }

    setSaving(true);
    setSyncing();
    try {
      const res = await fetch(`/api/opname/${opname.id}`, {
        method: "POST",
      });
      const json = (await res.json()) as {
        syncedAt?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Gagal memfinalisasi opname.");
      setSynced(json.syncedAt);
      showToast("success", json.message || "Stok opname berhasil difinalisasi.");
      setConfirmFinalize(false);
      await loadDetail();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal finalisasi.";
      setSyncFailed(msg);
      showToast("error", msg);
      setConfirmFinalize(false);
    } finally {
      setSaving(false);
    }
  };

  const discrepancyItems = items.filter((i) => i.difference !== 0);

  return (
    <AppShell
      title={opname ? opname.opname_name : "Detail Stok Opname"}
      subtitle={
        opname
          ? `${opname.opname_number} · Snapshot: ${formatDateTimeId(opname.snapshot_at)}`
          : ""
      }
      onRetrySync={loadDetail}
      headerAction={
        opname &&
        !isLocked && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={saveDraft}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 sm:text-sm"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Simpan Draft</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmFinalize(true)}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 sm:text-sm"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Finalisasi</span>
            </button>
          </div>
        )
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/stok-opname"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Stok Opname</span>
        </Link>

        {opname?.status === "Finalized" && (
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            Difinalisasi pada {formatDateTimeId(opname.finalized_at)} (Terkunci)
          </span>
        )}
      </div>

      {loading ? (
        <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : !opname ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          Sesi stok opname tidak ditemukan.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Summary Strip */}
          <section className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Total Barang</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {items.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Sesuai</p>
              <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {items.length - discrepancyItems.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Ada Selisih</p>
              <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
                {discrepancyItems.length}
              </p>
            </div>
          </section>

          {/* Items Table / Cards */}
          <div className="space-y-3">
            {items.map((item) => {
              const diff = item.difference;
              const diffLabel =
                diff === 0 ? "Sesuai" : diff < 0 ? "Kurang" : "Lebih";
              const diffBadge =
                diff === 0
                  ? "bg-emerald-100 text-emerald-800"
                  : diff < 0
                  ? "bg-red-100 text-red-800"
                  : "bg-blue-100 text-blue-800";

              let serialsText = "";
              try {
                serialsText = (JSON.parse(item.counted_serials || "[]") as string[]).join(", ");
              } catch {
                serialsText = "";
              }

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900">
                          {item.product_name}
                        </p>
                        <ProductConditionBadge condition={item.product_condition} />
                      </div>
                      <p className="text-xs text-slate-500">
                        {item.product_sku} · {item.category_name} · Tanggal opname{" "}
                        {formatDateId(opname.opname_date)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${diffBadge}`}
                    >
                      {diffLabel} ({diff > 0 ? `+${diff}` : diff})
                    </span>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                      <p className="text-[11px] font-medium text-slate-500">
                        Stok Sistem (Snapshot)
                      </p>
                      <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                        {formatNumber(item.system_quantity)} {item.unit_name}
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor={`phys-${item.product_id}`}
                        className="block text-[11px] font-semibold text-slate-700"
                      >
                        Jumlah Fisik ({item.unit_name})
                      </label>
                      <input
                        id={`phys-${item.product_id}`}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        disabled={isLocked}
                        value={String(item.physical_quantity)}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, "");
                          const num = raw === "" ? 0 : Number.parseInt(raw, 10);
                          updateItemField(item.product_id, {
                            physical_quantity: num,
                          });
                        }}
                        className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 tabular-nums disabled:bg-slate-100"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`note-${item.product_id}`}
                        className="block text-[11px] font-semibold text-slate-700"
                      >
                        Catatan Selisih
                      </label>
                      <input
                        id={`note-${item.product_id}`}
                        type="text"
                        disabled={isLocked}
                        value={item.notes}
                        onChange={(e) =>
                          updateItemField(item.product_id, { notes: e.target.value })
                        }
                        placeholder="Alasan selisih (opsional)"
                        className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-100"
                      />
                    </div>

                    {item.track_serial_number && (
                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`sn-opn-${item.product_id}`}
                          className="block text-[11px] font-semibold text-slate-700"
                        >
                          Nomor Seri Terhitung Fisik (pisahkan dengan koma)
                        </label>
                        <input
                          id={`sn-opn-${item.product_id}`}
                          type="text"
                          disabled={isLocked}
                          value={serialsText}
                          onChange={(e) => {
                            const arr = e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean);
                            updateItemField(item.product_id, {
                              counted_serials: JSON.stringify(arr),
                            });
                          }}
                          className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 disabled:bg-slate-100"
                        />
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmFinalize}
        title="Finalisasi Stok Opname?"
        description={`Terdapat ${discrepancyItems.length} barang dengan selisih. Finalisasi akan membuat jurnal penyesuaian stok (OPNAME_ADJUSTMENT) secara otomatis dan mengunci sesi ini agar tidak dapat diubah kembali.`}
        confirmLabel="Ya, Finalisasi Sekarang"
        busy={saving}
        onConfirm={handleFinalize}
        onCancel={() => setConfirmFinalize(false)}
      />
    </AppShell>
  );
}
