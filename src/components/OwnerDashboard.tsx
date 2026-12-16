"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  BarChart3,
  Wallet,
  Utensils,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  MapPin,
  Clock,
  QrCode,
  Banknote,
  AlertTriangle,
  Package,
  XCircle,
} from "lucide-react";
import { formatRupiah, formatDateTimeID, formatTimeWIB } from "@/lib/format";

interface DashboardKpi {
  totalOmzetHariIni: number;
  omzetQrisHariIni: number;
  omzetTunaiHariIni: number;
  totalPorsiTerjual: number;
  totalTransaksiBerhasil: number;
  jumlahAnomaliHariIni: number;
  totalAnomaliUnderpaid: number;
  potensiKerugianDicegah: number;
  lowStockCount: number;
}

interface TransactionRow {
  id: string;
  orderCode: string;
  paymentMethod: string;
  status: string;
  expectedAmount: number;
  paidAmount: number;
  outletTag: string;
  bomDeducted: boolean;
  gatewayProvider: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    menuName: string;
    quantity: number;
    subtotal: number;
  }>;
}

interface AnomalyLogRow {
  id: string;
  orderCode: string;
  anomalyType: string;
  expectedAmount: number;
  actualAmount: number;
  shortfallAmount: number;
  outletTag: string;
  description: string;
  createdAt: string;
}

interface DashboardResponse {
  kpi: DashboardKpi;
  transactions: TransactionRow[];
  anomalyLogs: AnomalyLogRow[];
  outlets?: string[];
}

const STATUS_FILTERS = [
  { key: "ALL", label: "Semua" },
  { key: "PAID", label: "PAID (Lunas)" },
  { key: "PENDING", label: "PENDING" },
  { key: "ANOMALY_UNDERPAID", label: "ANOMALY_UNDERPAID" },
  { key: "CANCELLED", label: "CANCELLED" },
];

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case "PAID":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-black text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" />
          PAID
        </span>
      );
    case "ANOMALY_UNDERPAID":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-xs font-black text-white">
          <AlertTriangle className="h-3.5 w-3.5" />
          ANOMALY_UNDERPAID
        </span>
      );
    case "PENDING":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-black text-amber-900">
          <Clock className="h-3.5 w-3.5" />
          PENDING
        </span>
      );
    case "CANCELLED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-black text-slate-700">
          <XCircle className="h-3.5 w-3.5" />
          CANCELLED
        </span>
      );
    default:
      return (
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
          {status}
        </span>
      );
  }
}

export function OwnerDashboard() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [outletFilter, setOutletFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async (status: string, outlet: string) => {
    try {
      setRefreshing(true);
      const res = await fetch(
        `/api/dashboard?status=${encodeURIComponent(status)}&outlet=${encodeURIComponent(outlet)}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("Gagal memuat dashboard.");
      const json = (await res.json()) as DashboardResponse;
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
    fetch(
      `/api/dashboard?status=${encodeURIComponent(statusFilter)}&outlet=${encodeURIComponent(outletFilter)}`,
      { cache: "no-store" }
    )
      .then((res) => {
        if (!res.ok) throw new Error("Gagal memuat dashboard.");
        return res.json() as Promise<DashboardResponse>;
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
  }, [statusFilter, outletFilter]);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-200" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  const { kpi, transactions, anomalyLogs, outlets = [] } = data;
  const qrisSharePct =
    kpi.totalOmzetHariIni > 0
      ? Math.round((kpi.omzetQrisHariIni / kpi.totalOmzetHariIni) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-emerald-600" />
            <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
              Dashboard Pemilik &amp; Log Anti-Kecurangan
            </h1>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
            Transparansi omzet QRIS vs Tunai secara real-time beserta pelacakan pola
            percobaan bayar kurang di seluruh gerobak.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2">
            <MapPin className="h-4 w-4 text-orange-600" />
            <label htmlFor="dashboard-outlet-filter" className="sr-only">
              Filter Gerobak
            </label>
            <select
              id="dashboard-outlet-filter"
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
              className="bg-transparent text-xs font-extrabold text-slate-800 outline-none sm:text-sm"
            >
              <option value="ALL">Semua Gerobak</option>
              {outlets.map((outlet) => (
                <option key={outlet} value={outlet}>
                  {outlet}
                </option>
              ))}
            </select>
          </div>
          {kpi.lowStockCount > 0 && (
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 px-3.5 py-2.5 text-xs font-extrabold text-amber-900 hover:bg-amber-200"
            >
              <Package className="h-4 w-4 text-amber-700" />
              {kpi.lowStockCount} Bahan Menipis
            </Link>
          )}
          <button
            type="button"
            onClick={() => loadDashboard(statusFilter, outletFilter)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-100 active:scale-95"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh Live
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Total Omzet Hari Ini (QRIS vs Tunai) */}
        <div className="rounded-2xl border-2 border-emerald-500/30 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-slate-500">
            <span>Total Omzet Hari Ini</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-black text-slate-950">
            {formatRupiah(kpi.totalOmzetHariIni)}
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="bg-emerald-500"
                style={{ width: `${qrisSharePct}%` }}
              />
              <div
                className="bg-amber-500"
                style={{ width: `${100 - qrisSharePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-emerald-700">
                QRIS: {formatRupiah(kpi.omzetQrisHariIni)}
              </span>
              <span className="text-amber-700">
                Tunai: {formatRupiah(kpi.omzetTunaiHariIni)}
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Total Porsi Terjual */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-slate-500">
            <span>Total Porsi Terjual</span>
            <Utensils className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-2 text-3xl font-black text-slate-950">
            {kpi.totalPorsiTerjual}{" "}
            <span className="text-base font-bold text-slate-500">porsi</span>
          </div>
          <div className="mt-2 text-xs font-semibold text-slate-500">
            Terhitung dari transaksi berstatus LUNAS hari ini
          </div>
        </div>

        {/* Card 3: Total Transaksi Berhasil */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-slate-500">
            <span>Transaksi Berhasil</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-black text-emerald-700">
            {kpi.totalTransaksiBerhasil}
          </div>
          <div className="mt-2 text-xs font-semibold text-slate-500">
            100% terverifikasi nominal pas &amp; BOM terpotong
          </div>
        </div>

        {/* Card 4: Jumlah Anomali / Percobaan Gagal */}
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-red-700">
            <span>Anomali / Percobaan Gagal</span>
            <ShieldAlert className="h-5 w-5 text-red-600" />
          </div>
          <div className="mt-2 text-3xl font-black text-red-700">
            {kpi.jumlahAnomaliHariIni}{" "}
            <span className="text-sm font-bold text-red-600">kejadian hari ini</span>
          </div>
          <div className="mt-2 inline-block rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-black text-white">
            Kerugian Dicegah: {formatRupiah(kpi.potensiKerugianDicegah)}
          </div>
        </div>
      </section>

      {/* Anomaly & Fraud Log Section */}
      <section className="rounded-2xl border-2 border-red-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-100 text-red-600">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 sm:text-lg">
                Log Anomali &amp; Deteksi Kecurangan QRIS
              </h2>
              <p className="text-xs text-slate-500">
                Menyoroti percobaan bayar kurang (mis. Rp1.000) dan transaksi batal/timeout
                lengkap dengan lokasi gerobak.
              </p>
            </div>
          </div>
          <span className="w-fit rounded-full bg-red-100 px-3 py-1 text-xs font-black text-red-800">
            {anomalyLogs.length} Catatan Tercatat
          </span>
        </div>

        {anomalyLogs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50 p-6 text-center text-sm font-bold text-emerald-800">
            Belum ada anomali pembayaran tercatat. Semua transaksi berjalan normal.
          </div>
        ) : (
          <div className="space-y-3">
            {anomalyLogs.map((log) => {
              const isUnderpaid = log.anomalyType === "ANOMALY_UNDERPAID";
              const isAmountMismatch = log.anomalyType === "AMOUNT_MISMATCH";
              const badgeLabel = isUnderpaid
                ? "BAYAR KURANG / FRAUD"
                : isAmountMismatch
                  ? "NOMINAL TIDAK COCOK"
                  : "BATAL / TIMEOUT";
              return (
                <div
                  key={log.id}
                  className={`rounded-2xl border p-4 ${
                    isUnderpaid || isAmountMismatch
                      ? "border-red-300 bg-red-50/70"
                      : "border-amber-200 bg-amber-50/60"
                  }`}
                >
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-black uppercase ${
                          isUnderpaid || isAmountMismatch
                            ? "bg-red-600 text-white"
                            : "bg-amber-500 text-slate-950"
                        }`}
                      >
                        {badgeLabel}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-slate-800">
                        {log.orderCode}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-xs font-bold text-slate-700 shadow-xs">
                        <MapPin className="h-3.5 w-3.5 text-orange-600" />
                        {log.outletTag}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-slate-500">
                      {formatDateTimeID(log.createdAt)}
                    </div>
                  </div>

                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    {log.description}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-3 text-xs">
                    <div className="rounded-xl bg-white px-3 py-1.5 font-bold text-slate-700 shadow-xs">
                      Seharusnya:{" "}
                      <span className="text-slate-950">
                        {formatRupiah(log.expectedAmount)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-white px-3 py-1.5 font-bold text-red-700 shadow-xs">
                      Dibayar Aktual:{" "}
                      <span>{formatRupiah(log.actualAmount)}</span>
                    </div>
                    {log.shortfallAmount > 0 && (
                      <div className="rounded-xl bg-red-600 px-3 py-1.5 font-black text-white">
                        Selisih Kurang: -{formatRupiah(log.shortfallAmount)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Live Transaction History Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h2 className="text-base font-black text-slate-900 sm:text-lg">
              Riwayat Transaksi Live
            </h2>
            <p className="text-xs text-slate-500">
              Filter berdasarkan status pembayaran untuk audit kasir harian.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                  statusFilter === f.key
                    ? "bg-slate-900 text-amber-400"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-slate-200 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                <th className="px-3 py-3">Waktu &amp; Kode</th>
                <th className="px-3 py-3">Gerobak / Outlet</th>
                <th className="px-3 py-3">Metode</th>
                <th className="px-3 py-3">Detail Pesanan</th>
                <th className="px-3 py-3 text-right">Tagihan</th>
                <th className="px-3 py-3 text-right">Dibayar</th>
                <th className="px-3 py-3">Stok BOM</th>
                <th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-sm font-semibold text-slate-400"
                  >
                    Tidak ada transaksi dengan filter status &ldquo;{statusFilter}&rdquo;.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={`transition hover:bg-slate-50 ${
                      tx.status === "ANOMALY_UNDERPAID" ? "bg-red-50/40" : ""
                    }`}
                  >
                    <td className="px-3 py-3">
                      <div className="font-mono text-xs font-extrabold text-slate-900">
                        {tx.orderCode}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatTimeWIB(tx.createdAt)} WIB
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs font-bold text-slate-700">
                      {tx.outletTag}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-extrabold ${
                          tx.paymentMethod === "QRIS"
                            ? "bg-sky-100 text-sky-900"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {tx.paymentMethod === "QRIS" ? (
                          <QrCode className="h-3.5 w-3.5" />
                        ) : (
                          <Banknote className="h-3.5 w-3.5" />
                        )}
                        {tx.paymentMethod}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">
                      {tx.items
                        .map((i) => `${i.quantity}x ${i.menuName}`)
                        .join(", ")}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-slate-900">
                      {formatRupiah(tx.expectedAmount)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-black ${
                        tx.status === "ANOMALY_UNDERPAID"
                          ? "text-red-600"
                          : tx.status === "PAID"
                            ? "text-emerald-700"
                            : "text-slate-400"
                      }`}
                    >
                      {formatRupiah(tx.paidAmount)}
                    </td>
                    <td className="px-3 py-3">
                      {tx.bomDeducted ? (
                        <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                          Terpotong
                        </span>
                      ) : (
                        <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-500">
                          Tidak Dipotong
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={tx.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
