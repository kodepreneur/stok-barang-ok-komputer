"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Edit2, Plus, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { CategoryRecord } from "@/lib/types/inventory";

interface CategoryWithCount extends CategoryRecord {
  product_count: number;
}

export default function KategoriPage() {
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CategoryWithCount | null>(null);

  const loadCategories = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoading(true);
    try {
      const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
      const res = await fetch(`/api/categories${qs}`, { cache: "no-store" });
      const data = (await res.json()) as {
        categories: CategoryWithCount[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat kategori.");
      setCategories(data.categories);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Gagal memuat kategori");
    } finally {
      setLoading(false);
    }
  }, [authenticated, query, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadCategories(), 150);
    return () => clearTimeout(t);
  }, [loadCategories]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setSyncing();
    try {
      const res = await fetch("/api/categories", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId ?? undefined,
          name: name.trim(),
          description: description.trim(),
        }),
      });
      const json = (await res.json()) as { syncedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan kategori.");
      setSynced(json.syncedAt);
      showToast(
        "success",
        editingId ? "Kategori berhasil diperbarui." : "Kategori baru berhasil ditambahkan."
      );
      setEditingId(null);
      setName("");
      setDescription("");
      await loadCategories();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan.";
      setSyncFailed(msg);
      showToast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (cat: CategoryWithCount) => {
    const nextStatus = cat.status === "Active" ? "Inactive" : "Active";
    setSyncing();
    try {
      const res = await fetch("/api/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: cat.id, status: nextStatus }),
      });
      const json = (await res.json()) as { syncedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal mengubah status.");
      setSynced(json.syncedAt);
      showToast(
        "success",
        `Kategori "${cat.name}" ${nextStatus === "Active" ? "diaktifkan" : "dinonaktifkan"}.`
      );
      await loadCategories();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal mengubah status.";
      setSyncFailed(msg);
      showToast("error", msg);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setSyncing();
    try {
      const res = await fetch(
        `/api/categories?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { syncedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal menghapus kategori.");
      setSynced(json.syncedAt);
      showToast("success", `Kategori "${deleteTarget.name}" dihapus.`);
      setDeleteTarget(null);
      await loadCategories();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus.";
      setSyncFailed(msg);
      showToast("error", msg);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Kategori Barang"
      subtitle="Kelola pengelompokan produk komputer dan aksesori"
      onRetrySync={loadCategories}
    >
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        {/* Form Card */}
        <section className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">
            {editingId ? "Edit Kategori" : "Tambah Kategori Baru"}
          </h2>
          <form onSubmit={handleSave} className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="cat-name" className="block text-xs font-semibold text-slate-700">
                Nama Kategori <span className="text-red-600">*</span>
              </label>
              <input
                id="cat-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Webcam & Audio"
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="cat-desc" className="block text-xs font-semibold text-slate-700">
                Deskripsi
              </label>
              <textarea
                id="cat-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Keterangan singkat kategori..."
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="touch-target inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{editingId ? "Simpan" : "Tambah Kategori"}</span>
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setName("");
                    setDescription("");
                  }}
                  className="touch-target rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700"
                >
                  Batal
                </button>
              )}
            </div>
          </form>
        </section>

        {/* List */}
        <section className="space-y-4">
          <search className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="search-cat" className="sr-only">
              Cari kategori
            </label>
            <input
              id="search-cat"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kategori..."
              className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900"
            />
          </search>

          {loading && categories.length === 0 ? (
            <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ) : (
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-slate-900">{cat.name}</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          cat.status === "Active"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {cat.status === "Active" ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {cat.description || "Tanpa deskripsi"} ·{" "}
                      <strong className="tabular-nums text-slate-700">
                        {cat.product_count} barang
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleStatus(cat)}
                      className="touch-target rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {cat.status === "Active" ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit kategori ${cat.name}`}
                      onClick={() => {
                        setEditingId(cat.id);
                        setName(cat.name);
                        setDescription(cat.description);
                      }}
                      className="touch-target rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    >
                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus kategori ${cat.name}`}
                      disabled={cat.product_count > 0}
                      title={
                        cat.product_count > 0
                          ? "Tidak bisa dihapus karena masih digunakan oleh barang"
                          : "Hapus kategori"
                      }
                      onClick={() => setDeleteTarget(cat)}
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
        title="Hapus Kategori?"
        description={`Kategori "${deleteTarget?.name ?? ""}" akan dihapus permanen dari daftar kategori.`}
        confirmLabel="Hapus"
        variant="danger"
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
