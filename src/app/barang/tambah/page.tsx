"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ProductForm } from "@/components/ProductForm";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { CategoryRecord, UnitRecord, WorkspaceConfig } from "@/lib/types/inventory";

export default function TambahBarangPage() {
  const { authenticated } = useWorkspace();
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [config, setConfig] = useState<WorkspaceConfig | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authenticated) return;
    fetch("/api/products", { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (d: {
          categories: CategoryRecord[];
          units: UnitRecord[];
          config: WorkspaceConfig;
        }) => {
          setCategories(d.categories);
          setUnits(d.units);
          setConfig(d.config);
        }
      )
      .finally(() => setLoading(false));
  }, [authenticated]);

  return (
    <AppShell
      title="Tambah Barang"
      subtitle="Tambahkan produk atau komponen baru ke katalog toko"
    >
      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (
        <ProductForm
          mode="create"
          categories={categories}
          units={units}
          defaultMinStock={config?.default_min_stock ?? 3}
          defaultUnitId={config?.default_unit_id ?? ""}
          defaultTrackSerial={config?.default_track_serial ?? false}
        />
      )}
    </AppShell>
  );
}
