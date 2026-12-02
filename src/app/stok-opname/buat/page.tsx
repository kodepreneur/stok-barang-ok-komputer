"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { CategoryRecord } from "@/lib/types/inventory";

export default function BuatStokOpnamePage() {
  const router = useRouter();
  const { authenticated, setSyncing, setSynced, setSyncFailed, showToast } =
    useWorkspace();

  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [opnameName, setOpnameName] = useState(() => {
    const label = new Intl.DateTimeFormat("id-ID", {
      month: "long",
      year: "numeric",
    }).format(new Date());
    return `Stok Opname ${label}`;
  });
  const [opnameDate, setOpnameDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [scopeType, setScopeType] = useState<"ALL" | "CATEGORIES">("ALL");
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authenticated) return;
    fetch("/api/opname", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { categories?: CategoryRecord[] }) => {
        setCategories(d.categories ?? []);
      });
  }, [authenticated]);

  const toggleCategory = (id: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (scopeType === "CATEGORIES" && selectedCategoryIds.length === 0) {
      setErrorMsg("Pilih minimal 1 kategori untuk sesi stok opname.");
      return;
    }

    setSubmitting(true);
    setSyncing();
    try {
      const res = await fetch("/api/opname", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opname_name: opnameName.trim(),
          opname_date: opnameDate,
          scope_type: scopeType,
          scope_category_ids: selectedCategoryIds,
          notes: notes.trim(),
        }),
      });
      const json = (await res.json()) as {
        opname?: { id: string };
        syncedAt?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Gagal membuat sesi opname.");

      setSynced(json.syncedAt);
      showToast("success", "Sesi stok opname berhasil dibuat dengan snapshot stok sistem.");
      router.push(json.opname ? `/stok-opname/${json.opname.id}` : "/stok-opname");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal membuat opname.";
      setErrorMsg(msg);
      setSyncFailed(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Buat Stok Opname"
      subtitle="Sistem akan mengambil snapshot saldo stok saat sesi dimulai"
    >
      <form onSubmit={handleSubmit} className="max-w-2xl space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {errorMsg}
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <label htmlFor="opn-name" className="block text-xs font-semibold text-slate-700">
              Nama Sesi Stok Opname <span className="text-red-600">*</span>
            </label>
            <input
              id="opn-name"
              type="text"
              required
              value={opnameName}
              onChange={(e) => setOpnameName(e.target.value)}
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="opn-date" className="block text-xs font-semibold text-slate-700">
              Tanggal Penghitungan Fisik <span className="text-red-600">*</span>
            </label>
            <input
              id="opn-date"
              type="date"
              required
              value={opnameDate}
              onChange={(e) => setOpnameDate(e.target.value)}
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 sm:max-w-xs"
            />
          </div>

          <fieldset>
            <legend className="text-xs font-semibold text-slate-700">
              Cakupan Barang
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-sm">
                <input
                  type="radio"
                  name="scope"
                  checked={scopeType === "ALL"}
                  onChange={() => setScopeType("ALL")}
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span className="font-medium text-slate-900">Semua Barang Aktif</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-sm">
                <input
                  type="radio"
                  name="scope"
                  checked={scopeType === "CATEGORIES"}
                  onChange={() => setScopeType("CATEGORIES")}
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span className="font-medium text-slate-900">Kategori Tertentu</span>
              </label>
            </div>
          </fieldset>

          {scopeType === "CATEGORIES" && (
            <div>
              <p className="text-xs font-semibold text-slate-700">
                Pilih Kategori ({selectedCategoryIds.length} terpilih)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {categories.map((cat) => {
                  const checked = selectedCategoryIds.includes(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                        checked
                          ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCategory(cat.id)}
                        className="h-3.5 w-3.5 accent-[#2563EB]"
                      />
                      <span>{cat.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="opn-notes" className="block text-xs font-semibold text-slate-700">
              Catatan
            </label>
            <textarea
              id="opn-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan pelaksanaan stok opname..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900"
            />
          </div>
        </section>

        <div className="flex justify-end gap-2.5">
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
            {submitting ? "Membuat Sesi..." : "Mulai Stok Opname"}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
