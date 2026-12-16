"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  Volume2,
  Loader2,
} from "lucide-react";
import { formatRupiah, formatRupiahSpoken } from "@/lib/format";
import {
  playSuccessChime,
  playWarningSiren,
  speakIndonesian,
} from "@/lib/speech";

export interface PosTransactionItem {
  id: string;
  menuName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface PosTransaction {
  id: string;
  orderCode: string;
  paymentMethod: string;
  status: "PENDING" | "PAID" | "ANOMALY_UNDERPAID" | "CANCELLED" | string;
  expectedAmount: number;
  paidAmount: number;
  outletTag: string;
  qrisPayload: string | null;
  bomDeducted: boolean;
  items: PosTransactionItem[];
}

interface QrisPaymentModalProps {
  transaction: PosTransaction;
  onCompleteReset: () => void;
  onDismiss: () => void;
}

export function QrisPaymentModal({
  transaction: initialTx,
  onCompleteReset,
  onDismiss,
}: QrisPaymentModalProps) {
  const [tx, setTx] = useState<PosTransaction>(initialTx);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [simulating, setSimulating] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [countdown, setCountdown] = useState(4);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);
  const announcedStatusRef = useRef<string | null>(null);

  // Timer detik menunggu pembayaran
  useEffect(() => {
    if (tx.status !== "PENDING") return;
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [tx.status]);

  // Polling status transaksi ke backend setiap 2 detik (agar real webhook langsung terdeteksi)
  useEffect(() => {
    if (tx.status !== "PENDING") return;

    let active = true;
    const checkStatus = async () => {
      try {
        const res = await fetch(`/api/transactions/${encodeURIComponent(tx.orderCode)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { transaction?: PosTransaction };
        if (active && data.transaction && data.transaction.status !== "PENDING") {
          setTx(data.transaction);
        }
      } catch {
        // abaikan error jaringan sementara
      }
    };

    checkStatus();
    const poll = setInterval(checkStatus, 2000);

    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [tx.orderCode, tx.status]);

  // Trigger suara TTS & audio alert tepat sekali ketika status berubah dari PENDING
  useEffect(() => {
    if (tx.status === "PENDING") return;
    if (announcedStatusRef.current === tx.status) return;
    announcedStatusRef.current = tx.status;

    if (tx.status === "PAID") {
      playSuccessChime();
      const spokenNominal = formatRupiahSpoken(tx.paidAmount || tx.expectedAmount);
      speakIndonesian(`Pembayaran QRIS berhasil, ${spokenNominal}. Terima kasih.`);
    } else if (tx.status === "ANOMALY_UNDERPAID") {
      playWarningSiren();
      const expectedSpoken = formatRupiahSpoken(tx.expectedAmount);
      const paidSpoken = formatRupiahSpoken(tx.paidAmount);
      speakIndonesian(
        `Peringatan! Nominal pembayaran tidak sesuai! Tagihan ${expectedSpoken}, tetapi hanya dibayar ${paidSpoken}!`,
        { rate: 1.05 }
      );
    } else if (tx.status === "CANCELLED") {
      speakIndonesian("Pembayaran QRIS dibatalkan.");
    }
  }, [tx.status, tx.paidAmount, tx.expectedAmount]);

  // Auto-reset layar hijau LUNAS setelah 4 detik
  useEffect(() => {
    if (tx.status !== "PAID") return;

    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const timer = setTimeout(() => {
      onCompleteReset();
    }, 4000);

    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [tx.status, onCompleteReset]);

  // Simulator Webhook Caller
  const triggerWebhookSimulation = useCallback(
    async (mode: "EXACT" | "UNDERPAID" | "CANCEL") => {
      if (simulating) return;
      setSimulating(mode);
      setSimFeedback(null);

      try {
        const payload =
          mode === "EXACT"
            ? {
                order_id: tx.orderCode,
                transaction_status: "settlement",
                gross_amount: String(tx.expectedAmount),
                provider: "SIMULATOR_MIDTRANS",
              }
            : mode === "UNDERPAID"
              ? {
                  order_id: tx.orderCode,
                  transaction_status: "settlement",
                  gross_amount: "1000",
                  provider: "SIMULATOR_MIDTRANS",
                }
              : {
                  order_id: tx.orderCode,
                  transaction_status: "expire",
                  gross_amount: "0",
                  provider: "SIMULATOR_MIDTRANS",
                  reason: "Simulasi pelanggan membatalkan pembayaran / QRIS timeout.",
                };

        const res = await fetch("/api/webhooks/qris", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          transaction?: PosTransaction;
          error?: string;
        };

        if (data.transaction) {
          setTx(data.transaction);
        } else if (data.error) {
          setSimFeedback(data.error);
        }
      } catch {
        setSimFeedback("Gagal mengirim simulasi webhook ke server.");
      } finally {
        setSimulating(null);
      }
    },
    [simulating, tx.orderCode, tx.expectedAmount]
  );

  const handleCancelPending = useCallback(async () => {
    if (cancelling || simulating) return;
    setCancelling(true);
    setSimFeedback(null);

    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(tx.orderCode)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL" }),
      });
      const data = (await res.json()) as {
        transaction?: PosTransaction;
        error?: string;
      };
      if (data.transaction) {
        setTx(data.transaction);
      } else if (data.error) {
        setSimFeedback(data.error);
      }
    } catch {
      setSimFeedback("Gagal membatalkan transaksi ke server.");
    } finally {
      setCancelling(false);
    }
  }, [cancelling, simulating, tx.orderCode]);

  // ============================================================================
  // FULL-SCREEN CONFIRMATION: PAID (HIJAU TERANG - 4 DETIK AUTO RESET)
  // ============================================================================
  if (tx.status === "PAID") {
    return (
      <div
        onClick={onCompleteReset}
        className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-emerald-600 p-6 text-center text-white"
      >
        <div className="mb-6 flex h-32 w-32 items-center justify-center rounded-full bg-white text-emerald-600 shadow-2xl">
          <CheckCircle2 className="h-24 w-24 stroke-[2.5]" />
        </div>

        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-emerald-800/60 px-4 py-1.5 text-sm font-bold uppercase tracking-wider text-emerald-100">
          <Volume2 className="h-4 w-4" />
          Pembayaran QRIS Terverifikasi Server
        </div>

        <h2 className="text-4xl font-black tracking-tight drop-shadow sm:text-6xl">
          LUNAS - {formatRupiah(tx.paidAmount || tx.expectedAmount)}
        </h2>

        <p className="mt-3 text-lg font-bold text-emerald-100 sm:text-xl">
          Kode Transaksi: {tx.orderCode}
        </p>

        <div className="mt-6 w-full max-w-md rounded-2xl bg-emerald-700/70 p-4 text-left text-sm">
          <div className="mb-2 font-bold text-emerald-100">Pesanan &amp; Stok BOM:</div>
          <ul className="space-y-1 text-white">
            {tx.items.map((item) => (
              <li key={item.id} className="flex justify-between font-semibold">
                <span>
                  {item.quantity}x {item.menuName}
                </span>
                <span>{formatRupiah(item.subtotal)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-emerald-500/50 pt-2 text-xs font-semibold text-emerald-100">
            ✓ Stok bahan baku otomatis terpotong di sistem inventori
          </div>
        </div>

        <div className="mt-8 rounded-2xl bg-white/15 px-6 py-3 text-base font-bold">
          Otomatis kembali ke layar kasir dalam {countdown} detik... (Ketuk layar untuk lanjut)
        </div>
      </div>
    );
  }

  // ============================================================================
  // FULL-SCREEN RED ALERT: ANOMALY_UNDERPAID (KECURANGAN / BAYAR KURANG)
  // ============================================================================
  if (tx.status === "ANOMALY_UNDERPAID") {
    const shortfall = Math.max(0, tx.expectedAmount - tx.paidAmount);
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-y-auto bg-red-600 p-5 text-center text-white">
        <div className="animate-pulse-fast mb-5 flex h-28 w-28 items-center justify-center rounded-full bg-white text-red-600 shadow-2xl">
          <AlertTriangle className="h-20 w-20 stroke-[2.5]" />
        </div>

        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-red-900/70 px-4 py-1.5 text-xs font-extrabold uppercase tracking-widest text-red-100 sm:text-sm">
          <ShieldAlert className="h-4 w-4" />
          Deteksi Anomali Pembayaran • {tx.outletTag}
        </div>

        <h2 className="max-w-2xl text-3xl font-black uppercase tracking-tight drop-shadow sm:text-5xl">
          PERINGATAN! NOMINAL PEMBAYARAN TIDAK SESUAI!
        </h2>

        <p className="mt-2 max-w-xl text-base font-bold text-red-100 sm:text-lg">
          JANGAN SERAHKAN PESANAN! Pembeli mengirim nominal lebih kecil dari tagihan.
        </p>

        <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-red-800/80 p-4">
            <div className="text-xs font-bold uppercase text-red-200">
              Tagihan Seharusnya
            </div>
            <div className="mt-1 text-2xl font-black text-white">
              {formatRupiah(tx.expectedAmount)}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-4 text-red-700 shadow-lg">
            <div className="text-xs font-extrabold uppercase text-red-500">
              Yang Masuk QRIS
            </div>
            <div className="mt-1 text-2xl font-black">
              {formatRupiah(tx.paidAmount)}
            </div>
          </div>
          <div className="rounded-2xl bg-red-950/80 p-4">
            <div className="text-xs font-bold uppercase text-amber-300">
              Selisih Kurang
            </div>
            <div className="mt-1 text-2xl font-black text-amber-300">
              -{formatRupiah(shortfall)}
            </div>
          </div>
        </div>

        <div className="mt-5 max-w-xl rounded-xl border border-red-300/40 bg-red-900/50 px-4 py-3 text-sm font-semibold text-red-100">
          Kejadian ini otomatis tercatat di <strong>Log Anomali Dashboard Owner</strong> (Kode:{" "}
          <span className="font-mono">{tx.orderCode}</span>). Stok bahan baku{" "}
          <strong>TIDAK dipotong</strong>.
        </div>

        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              playWarningSiren();
              speakIndonesian(
                `Peringatan! Nominal pembayaran tidak sesuai! Tagihan ${formatRupiahSpoken(
                  tx.expectedAmount
                )}, dibayar ${formatRupiahSpoken(tx.paidAmount)}.`
              );
            }}
            className="flex items-center gap-2 rounded-2xl border-2 border-white/80 bg-red-700 px-6 py-4 text-base font-extrabold text-white transition hover:bg-red-800 active:scale-95"
          >
            <Volume2 className="h-5 w-5" />
            Putar Ulang Peringatan Suara
          </button>

          <button
            type="button"
            onClick={onCompleteReset}
            className="rounded-2xl bg-white px-8 py-4 text-lg font-black text-red-700 shadow-xl transition hover:bg-red-50 active:scale-95"
          >
            Saya Mengerti — Kembali ke Kasir
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // FULL-SCREEN NOTICE: CANCELLED / TIMEOUT
  // ============================================================================
  if (tx.status === "CANCELLED") {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-900/95 p-6 text-center text-white">
        <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
          <XCircle className="h-16 w-16" />
        </div>
        <h2 className="text-3xl font-black text-amber-400">
          Transaksi Dibatalkan / Timeout
        </h2>
        <p className="mt-2 max-w-md text-slate-300">
          Kode <span className="font-mono font-bold text-white">{tx.orderCode}</span>{" "}
          sebesar {formatRupiah(tx.expectedAmount)} dicatat sebagai pembayaran batal. Stok
          bahan baku tidak dipotong.
        </p>
        <button
          type="button"
          onClick={onCompleteReset}
          className="mt-7 rounded-2xl bg-amber-400 px-8 py-4 text-lg font-black text-slate-950 transition hover:bg-amber-300 active:scale-95"
        >
          Kembali ke Kasir
        </button>
      </div>
    );
  }

  // ============================================================================
  // PENDING STATE: DYNAMIC QRIS MODAL + FLOATING SANDBOX SIMULATOR DRAWER
  // ============================================================================
  const minutes = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const seconds = String(elapsedSec % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6">
      <div className="relative my-auto w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Status Bar PENDING (Pulsing Amber/Red) */}
        <div className="flex items-center justify-between bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-3.5 w-3.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
              <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-white" />
            </span>
            <span className="text-sm font-black uppercase tracking-wide">
              MENUNGGU PEMBAYARAN QRIS...
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg bg-black/25 px-2.5 py-1 font-mono text-xs font-bold">
              <Clock className="h-3.5 w-3.5" />
              {minutes}:{seconds}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg bg-black/20 p-1.5 text-white transition hover:bg-black/40"
              aria-label="Tutup modal QRIS"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Dynamic QRIS Content */}
        <div className="p-5 text-center sm:p-6">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Dynamic QRIS Terkunci • Nominal Tidak Bisa Diubah Manual
          </div>

          <div className="mt-3 text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">
            {formatRupiah(tx.expectedAmount)}
          </div>
          <div className="mt-1 font-mono text-xs font-semibold text-slate-500">
            ID Transaksi: {tx.orderCode} • {tx.outletTag}
          </div>

          {/* QR Code Box */}
          <div className="mx-auto mt-5 flex w-fit flex-col items-center rounded-3xl border-4 border-slate-900 bg-white p-4 shadow-md">
            <div className="mb-2 text-xs font-black tracking-widest text-slate-800">
              QRIS • MASTER TAHU BULAT
            </div>
            <QRCodeSVG
              value={tx.qrisPayload || tx.orderCode}
              size={220}
              level="M"
              includeMargin={false}
            />
            <div className="mt-2.5 text-[11px] font-bold text-slate-500">
              Scan pakai GoPay / OVO / DANA / ShopeePay / M-Banking
            </div>
          </div>

          {/* Item ringkas */}
          <div className="mt-4 rounded-2xl bg-slate-50 p-3 text-left text-xs text-slate-700">
            <div className="flex flex-wrap gap-1.5">
              {tx.items.map((item) => (
                <span
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-800"
                >
                  {item.quantity}x {item.menuName}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              disabled={cancelling || simulating !== null}
              onClick={handleCancelPending}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700 transition hover:bg-red-100 disabled:opacity-60"
            >
              {cancelling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              <span>Batalkan Pesanan QRIS</span>
            </button>
          </div>
        </div>

        {/* Built-in Sandbox Simulator Panel (Collapsible Drawer) */}
        <div className="border-t-2 border-dashed border-slate-300 bg-slate-900 text-white">
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-5 py-3 text-left transition hover:bg-slate-800"
          >
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300 sm:text-sm">
                Sandbox Simulator Webhook (Mode Dev / Demo)
              </span>
            </div>
            {drawerOpen ? (
              <ChevronDown className="h-5 w-5 text-slate-400" />
            ) : (
              <ChevronUp className="h-5 w-5 text-slate-400" />
            )}
          </button>

          {drawerOpen && (
            <div className="space-y-2.5 px-5 pb-5 pt-1">
              <p className="text-xs text-slate-300">
                Uji langsung endpoint{" "}
                <code className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-300">
                  POST /api/webhooks/qris
                </code>{" "}
                untuk memverifikasi respons layar, suara TTS, dan potong stok BOM:
              </p>

              {simFeedback && (
                <div className="rounded-xl bg-red-500/20 px-3 py-2 text-xs font-bold text-red-200">
                  {simFeedback}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2">
                {/* Button A: Bayar Pas */}
                <button
                  type="button"
                  disabled={simulating !== null}
                  onClick={() => triggerWebhookSimulation("EXACT")}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-black text-slate-950 shadow transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-60"
                >
                  {simulating === "EXACT" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>
                    A. Simulasi Pelanggan Bayar Pas (Lunas {formatRupiah(tx.expectedAmount)})
                  </span>
                </button>

                {/* Button B: Simulasi Kecurangan Rp1.000 */}
                <button
                  type="button"
                  disabled={simulating !== null}
                  onClick={() => triggerWebhookSimulation("UNDERPAID")}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-black text-white shadow transition hover:bg-red-500 active:scale-[0.98] disabled:opacity-60"
                >
                  {simulating === "UNDERPAID" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <AlertTriangle className="h-4 w-4" />
                  )}
                  <span>B. Simulasi Kecurangan (Bayar Rp1.000)</span>
                </button>

                {/* Button C: Simulasi Batal / Timeout */}
                <button
                  type="button"
                  disabled={simulating !== null}
                  onClick={() => triggerWebhookSimulation("CANCEL")}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2.5 text-xs font-extrabold text-slate-200 transition hover:bg-slate-700 active:scale-[0.98] disabled:opacity-60"
                >
                  {simulating === "CANCEL" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  <span>C. Simulasi Batal / Timeout</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
