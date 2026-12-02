"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ProductForm } from "@/components/ProductForm";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { CategoryRecord, ProductRecord, UnitRecord } from "@/lib/types/inventory";

export default function EditBarangPage() {
  const { id } = useParams<{ id: string }>();
  const { authenticated } = useWorkspace();
  const [product, setProduct] = useState<ProductRecord | null>(null);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authenticated || !id) return;
    fetch(`/api/products/${id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (d: {
          product?: ProductRecord;
          categories?: CategoryRecord[];
          units?: UnitRecord[];
        }) => {
          setProduct(d.product ?? null);
          setCategories(d.categories ?? []);
          setUnits(d.units ?? []);
        }
      )
      .finally(() => setLoading(false));
  }, [authenticated, id]);

  return (
    <AppShell
      title="Edit Barang"
      subtitle={product ? `${product.sku} · ${product.name}` : "Memuat data..."}
    >
      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : !product ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          Barang tidak ditemukan.
        </div>
      ) : (
        <ProductForm
          mode="edit"
          initial={product}
          categories={categories}
          units={units}
        />
      )}
    </AppShell>
  );
}
