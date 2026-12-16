"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Package,
  AlertTriangle,
  PlusCircle,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
  Layers,
  History,
  CheckCircle2,
  X,
  Loader2,
} from "lucide-react";
import { formatRupiah, formatNumber, formatDateTimeID } from "@/lib/format";

interface EnrichedMaterial {
  id: string;
  code: string;
  name: string;
  unit: string;
  initialDailyStock: number;
  currentStock: number;
  minThreshold: number;
  unitCost: number;
  usedToday: number;
  restockedToday: number;
  estimatedCostUsedToday: number;
  isLowStock: boolean;
  stockRatio: number;
  updatedAt: string;
}

interface RecipeItem {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  category: string;
  bom: Array<{
    rawMaterialName: string;
    quantityUsed: number;
    unit: string;
  }>;
}

interface StockLogEntry {
  id: string;
  changeAmount: number;
  reason: string;
  referenceId: string | null;
  note: string | null;
  createdAt: string;
  rawMaterial: {
    name: string;
    unit: string;
    code: string;
  };
}

interface InventoryResponse {
  materials: EnrichedMaterial[];
  recipes: RecipeItem[];
  reconciliation: {
    omzetHariIni: number;
    totalTransaksiLunas: number;
    totalTahuTerjualPcs: number;
    totalEstimatedHppToday: number;
    estimatedGrossProfitToday: number;
    lowStockCount: number;
  };
  recentLogs: StockLogEntry[];
}

export function InventoryView() {
  const [data, setData] = useState<InventoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMaterial, setSelectedMaterial] =
    useState<EnrichedMaterial | null>(null);
  const [modalAction, setModalAction] = useState<
    "RESTOCK" | "ADJUST" | "SET_DAILY_OPENING"
  >("RESTOCK");
  const [inputAmount, setInputAmount] = useState("");
  const [inputNote, setInputNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fetchInventory = useCallback(async (silent = false) => {
    try {
      if (silent) setRefreshing(true);

      const res = await fetch("/api/inventory", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal mengambil data stok.");
      const json = (await res.json()) as InventoryResponse;
      setData(json);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/inventory", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Gagal mengambil data stok.");
        return res.json() as Promise<InventoryResponse>;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openStockModal = (
    material: EnrichedMaterial,
    action: "RESTOCK" | "ADJUST" | "SET_DAILY_OPENING"
  ) => {
    setSelectedMaterial(material);
    setModalAction(action);
    setModalError(null);
    setInputAmount(
      action === "RESTOCK"
        ? ""
        : action === "SET_DAILY_OPENING"
          ? String(material.initialDailyStock)
          : String(material.currentStock)
    );
    setInputNote("");
  };

  const handleSubmitStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMaterial || saving) return;

    const amount = Number(inputAmount);
    if (!Number.isFinite(amount) || amount < 0) {
      setModalError("Masukkan angka jumlah stok yang valid.");
      return;
    }

    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawMaterialId: selectedMaterial.id,
          action: modalAction,
          amount,
          note: inputNote,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan perubahan stok.");
      }

      setSelectedMaterial(null);
      setToast(`Stok ${selectedMaterial.name} berhasil diperbarui.`);
      setTimeout(() => setToast(null), 3500);
      await fetchInventory(true);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menyimpan perubahan stok."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-200" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  const { materials, recipes, reconciliation, recentLogs } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Package className="h-6 w-6 text-amber-600" />
            <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
              ERP Inventori &amp; Resep BOM Otomatis
            </h1>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
            Mencegah kebocoran stok: setiap bahan baku dipotong otomatis HANYA ketika
            transaksi berstatus <strong>LUNAS (PAID)</strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchInventory(true)}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-100 active:scale-95"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          Muat Ulang Data
        </button>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}

      {/* Rekonsiliasi Harian: Sisa Stok Sistem vs Omzet Masuk Hari Ini */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-emerald-700">
            <span>Omzet Masuk Hari Ini</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-950">
            {formatRupiah(reconciliation.omzetHariIni)}
          </div>
          <div className="mt-1 text-xs font-semibold text-emerald-700">
            Dari {reconciliation.totalTransaksiLunas} transaksi LUNAS
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
          <div className="text-xs font-bold uppercase text-amber-800">
            Tahu Terjual (Terpotong BOM)
          </div>
          <div className="mt-2 text-2xl font-black text-amber-950">
            {formatNumber(reconciliation.totalTahuTerjualPcs)} pcs
          </div>
          <div className="mt-1 text-xs font-semibold text-amber-800">
            Cocokkan dengan stok fisik gerobak
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-bold uppercase text-slate-500">
            Estimasi HPP Bahan Terpakai
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">
            {formatRupiah(reconciliation.totalEstimatedHppToday)}
          </div>
          <div className="mt-1 text-xs font-semibold text-emerald-700">
            Est. Margin Kotor: {formatRupiah(reconciliation.estimatedGrossProfitToday)}
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-sm ${
            reconciliation.lowStockCount > 0
              ? "border-red-300 bg-red-50"
              : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-600">
            <span>Status Stok Bahan</span>
            {reconciliation.lowStockCount > 0 && (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
          </div>
          <div
            className={`mt-2 text-2xl font-black ${
              reconciliation.lowStockCount > 0
                ? "text-red-700"
                : "text-emerald-700"
            }`}
          >
            {reconciliation.lowStockCount > 0
              ? `${reconciliation.lowStockCount} Bahan Menipis!`
              : "Semua Stok Aman"}
          </div>
          <div className="mt-1 text-xs font-semibold text-slate-500">
            Ambang batas peringatan otomatis aktif
          </div>
        </div>
      </section>

      {/* Kartu Sisa Stok Sistem & Input Harian */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900 sm:text-lg">
            Sisa Stok Sistem &amp; Rekonsiliasi Harian
          </h2>
          <span className="text-xs font-semibold text-slate-500">
            Klik Tambah Stok atau Opname Fisik untuk penyesuaian
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {materials.map((mat) => (
            <div
              key={mat.id}
              className={`flex flex-col justify-between rounded-2xl border-2 bg-white p-5 shadow-sm transition ${
                mat.isLowStock ? "border-red-400 ring-2 ring-red-100" : "border-slate-200"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-black text-slate-900">
                      {mat.name}
                    </h3>
                    <div className="text-xs font-semibold text-slate-500">
                      Batas minimal: {formatNumber(mat.minThreshold)} {mat.unit}
                    </div>
                  </div>
                  {mat.isLowStock ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-black text-white">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      STOK MENIPIS
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
                      AMAN
                    </span>
                  )}
                </div>

                {/* Angka Stok Besar */}
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span
                    className={`text-3xl font-black ${
                      mat.isLowStock ? "text-red-600" : "text-slate-950"
                    }`}
                  >
                    {formatNumber(mat.currentStock)}
                  </span>
                  <span className="text-sm font-bold text-slate-500">
                    {mat.unit} tersisa
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      mat.isLowStock
                        ? "bg-red-500"
                        : mat.stockRatio < 50
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.max(4, mat.stockRatio)}%` }}
                  />
                </div>

                {/* Detail Rekonsiliasi */}
                <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                  <div>
                    <div className="text-slate-500">Stok Awal Harian</div>
                    <div className="font-extrabold text-slate-800">
                      {formatNumber(mat.initialDailyStock)} {mat.unit}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Terpotong BOM Hari Ini</div>
                    <div className="font-extrabold text-orange-700">
                      -{formatNumber(mat.usedToday)} {mat.unit}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tombol Aksi */}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openStockModal(mat, "RESTOCK")}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-extrabold text-white transition hover:bg-slate-800 active:scale-95"
                >
                  <PlusCircle className="h-4 w-4 text-amber-400" />
                  Tambah Stok
                </button>
                <button
                  type="button"
                  onClick={() => openStockModal(mat, "ADJUST")}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 active:scale-95"
                >
                  <SlidersHorizontal className="h-4 w-4 text-slate-600" />
                  Stok Opname
                </button>
                <button
                  type="button"
                  onClick={() => openStockModal(mat, "SET_DAILY_OPENING")}
                  className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900 transition hover:bg-amber-100 active:scale-95"
                >
                  Set Stok Awal Harian (Buka Gerobak)
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Tabel Resep BOM (Bill of Materials) & Log Mutasi Stok */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Resep BOM */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="mb-4 flex items-center gap-2">
            <Layers className="h-5 w-5 text-amber-600" />
            <h2 className="text-base font-black text-slate-900">
              Resep Bill of Materials (BOM) per Menu
            </h2>
          </div>

          <div className="space-y-3">
            {recipes.map((recipe) => (
              <div
                key={recipe.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-extrabold text-slate-900">
                      {recipe.name}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">
                      ({recipe.subtitle})
                    </span>
                  </div>
                  <span className="rounded-lg bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-900">
                    {formatRupiah(recipe.price)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {recipe.bom.map((b, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
                    >
                      {b.rawMaterialName}:{" "}
                      <strong className="text-slate-950">
                        {formatNumber(b.quantityUsed)} {b.unit}
                      </strong>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Riwayat Mutasi Stok */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="mb-4 flex items-center gap-2">
            <History className="h-5 w-5 text-slate-700" />
            <h2 className="text-base font-black text-slate-900">
              Log Mutasi Stok Terbaru
            </h2>
          </div>

          <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
            {recentLogs.map((log) => {
              const isPositive = log.changeAmount > 0;
              return (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900">
                      {log.rawMaterial.name}
                    </div>
                    <div className="mt-0.5 text-slate-600">
                      {log.note || log.reason}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {formatDateTimeID(log.createdAt)}
                      {log.referenceId ? ` • Ref: ${log.referenceId}` : ""}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2 py-1 font-mono text-xs font-black ${
                      isPositive
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-orange-100 text-orange-800"
                    }`}
                  >
                    {isPositive ? "+" : ""}
                    {formatNumber(log.changeAmount)} {log.rawMaterial.unit}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Modal Input Stok / Stok Opname */}
      {selectedMaterial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">
                {modalAction === "RESTOCK"
                  ? `Tambah Stok: ${selectedMaterial.name}`
                  : modalAction === "SET_DAILY_OPENING"
                    ? `Set Stok Awal Harian: ${selectedMaterial.name}`
                    : `Stok Opname Fisik: ${selectedMaterial.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedMaterial(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Stok sistem saat ini:{" "}
              <strong>
                {formatNumber(selectedMaterial.currentStock)} {selectedMaterial.unit}
              </strong>
            </p>

            <form onSubmit={handleSubmitStock} className="mt-4 space-y-4">
              {modalError && (
                <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                  {modalError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  {modalAction === "RESTOCK"
                    ? `Jumlah Tambahan (${selectedMaterial.unit})`
                    : modalAction === "SET_DAILY_OPENING"
                      ? `Target Stok Awal Buka Gerobak (${selectedMaterial.unit})`
                      : `Jumlah Fisik Aktual di Gerobak (${selectedMaterial.unit})`}
                </label>
                <input
                  type="number"
                  step="any"
                  min={modalAction === "RESTOCK" ? 1 : 0}
                  required
                  value={inputAmount}
                  onChange={(e) => setInputAmount(e.target.value)}
                  placeholder={
                    modalAction === "RESTOCK" ? "Contoh: 500" : "Contoh: 850"
                  }
                  className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-lg font-black text-slate-900 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={inputNote}
                  onChange={(e) => setInputNote(e.target.value)}
                  placeholder="Contoh: Belanja pagi di pasar / hitung ulang sore"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedMaterial(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-black text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
