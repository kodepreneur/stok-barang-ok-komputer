"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Edit2, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { UnitRecord } from "@/lib/types/inventory";

interface UnitWithCount extends UnitRecord {
  product_count: number;
}

export default function SatuanPage() {
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [units, setUnits] = useState<UnitWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UnitWithCount | null>(null);

  const loadUnits = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const res = await fetch("/api/units", { cache: "no-store" });
      const data = (await res.json()) as { units: UnitWithCount[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal memuat satuan.");
      setUnits(data.units);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat satuan");
    } finally {
      setLoading(false);
    }
  }, [authenticated, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadUnits(), 0);
    return () => clearTimeout(t);
  }, [loadUnits]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setSyncing();
    try {
      const res = await fetch("/api/units", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId ?? undefined,
          name: name.trim(),
          symbol: (symbol || name).trim(),
        }),
      });
      const json = (await res.json()) as { syncedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan satuan.");
      setSynced(json.syncedAt);
      showToast(
        "success",
        editingId ? "Satuan diperbarui." : "Satuan baru ditambahkan."
      );
      setEditingId(null);
      setName("");
      setSymbol("");
      await loadUnits();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan satuan.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setSyncing();
    try {
      const res = await fetch(
        `/api/units?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { syncedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal menghapus satuan.");
      setSynced(json.syncedAt);
      showToast("success", `Satuan "${deleteTarget.name}" dihapus.`);
      setDeleteTarget(null);
      await loadUnits();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus satuan.";
      setSyncFailed(msg);
      showToast("error", msg);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Satuan"
      subtitle="Kelola satuan ukuran barang seperti Pcs, Unit, Set, Box, dan Meter"
      onRetrySync={loadUnits}
    >
      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <section className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">
            {editingId ? "Edit Satuan" : "Tambah Satuan Baru"}
          </h2>
          <form onSubmit={handleSave} className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="unit-name" className="block text-xs font-semibold text-slate-700">
                Nama Satuan <span className="text-red-600">*</span>
              </label>
              <input
                id="unit-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Dus / Karton"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="unit-symbol" className="block text-xs font-semibold text-slate-700">
                Simbol / Singkatan
              </label>
              <input
                id="unit-symbol"
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                placeholder="Contoh: dus"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="touch-target inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{editingId ? "Simpan" : "Tambah Satuan"}</span>
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setName("");
                    setSymbol("");
                  }}
                  className="touch-target rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700"
                >
                  Batal
                </button>
              )}
            </div>
          </form>
        </section>

        <section>
          {loading && units.length === 0 ? (
            <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ) : (
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {units.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {u.name}{" "}
                      <span className="font-mono text-xs text-slate-500">
                        ({u.symbol})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Digunakan oleh {u.product_count} barang
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Edit satuan ${u.name}`}
                      onClick={() => {
                        setEditingId(u.id);
                        setName(u.name);
                        setSymbol(u.symbol);
                      }}
                      className="touch-target rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    >
                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus satuan ${u.name}`}
                      disabled={u.product_count > 0}
                      title={
                        u.product_count > 0
                          ? "Tidak bisa dihapus karena masih digunakan barang"
                          : "Hapus satuan"
                      }
                      onClick={() => setDeleteTarget(u)}
                      className="touch-target rounded-lg border border-slate-200 p-2 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Satuan?"
        description={`Satuan "${deleteTarget?.name ?? ""}" akan dihapus permanen.`}
        confirmLabel="Hapus"
        variant="danger"
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
