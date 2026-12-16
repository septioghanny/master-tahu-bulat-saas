"use client";

import { useState, useEffect, useCallback } from "react";
import {
  QrCode,
  Banknote,
  Trash2,
  Plus,
  Minus,
  MapPin,
  CheckCircle2,
  Sparkles,
  ShoppingBag,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { formatRupiah, formatRupiahSpoken } from "@/lib/format";
import { playSuccessChime, speakIndonesian } from "@/lib/speech";
import { QrisPaymentModal, PosTransaction } from "@/components/QrisPaymentModal";

interface MenuItemDto {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  price: number;
  category: string;
  portionCount: number;
  tahuCount: number;
  accentColor: string;
}

const DEFAULT_OUTLET =
  process.env.NEXT_PUBLIC_DEFAULT_OUTLET || "Gerobak 01 - Alun-alun";

const BASE_OUTLET_OPTIONS = [
  "Gerobak 01 - Alun-alun",
  "Gerobak 02 - Pasar Baru",
  "Gerobak 03 - Depan Kampus",
];

const OUTLET_OPTIONS = BASE_OUTLET_OPTIONS.includes(DEFAULT_OUTLET)
  ? BASE_OUTLET_OPTIONS
  : [DEFAULT_OUTLET, ...BASE_OUTLET_OPTIONS];

const OUTLET_STORAGE_KEY = "mtb_selected_outlet";

const CARD_ACCENTS: Record<string, string> = {
  amber: "border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950",
  orange: "border-orange-400 bg-orange-50 hover:bg-orange-100 text-orange-950",
  rose: "border-rose-400 bg-rose-50 hover:bg-rose-100 text-rose-950",
  emerald: "border-emerald-400 bg-emerald-50 hover:bg-emerald-100 text-emerald-950",
  sky: "border-sky-400 bg-sky-50 hover:bg-sky-100 text-sky-950",
  purple: "border-purple-400 bg-purple-50 hover:bg-purple-100 text-purple-950",
};

const PRICE_BADGE_ACCENTS: Record<string, string> = {
  amber: "bg-amber-500 text-slate-950",
  orange: "bg-orange-500 text-white",
  rose: "bg-rose-600 text-white",
  emerald: "bg-emerald-600 text-white",
  sky: "bg-sky-600 text-white",
  purple: "bg-purple-600 text-white",
};

export function PosCashier() {
  const [menus, setMenus] = useState<MenuItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [outletTag, setOutletTag] = useState(DEFAULT_OUTLET);
  const [submitting, setSubmitting] = useState<"QRIS" | "TUNAI" | null>(null);
  const [pendingQrisTx, setPendingQrisTx] = useState<PosTransaction | null>(null);
  const [qrisModalOpen, setQrisModalOpen] = useState(false);
  const [cashSuccessTx, setCashSuccessTx] = useState<PosTransaction | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const savedOutlet = window.localStorage.getItem(OUTLET_STORAGE_KEY);
        if (savedOutlet && OUTLET_OPTIONS.includes(savedOutlet)) {
          setOutletTag(savedOutlet);
        }
      } catch {
        // abaikan jika localStorage diblokir browser
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleOutletChange = (nextOutlet: string) => {
    setOutletTag(nextOutlet);
    try {
      window.localStorage.setItem(OUTLET_STORAGE_KEY, nextOutlet);
    } catch {
      // abaikan jika localStorage diblokir browser
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/menu", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Gagal memuat menu.");
        return res.json() as Promise<{ items: MenuItemDto[] }>;
      })
      .then((data) => {
        if (!active) return;
        setMenus(data.items);
        setErrorMsg(null);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg(
          "Gagal memuat daftar menu dari database. Pastikan server aktif."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Auto-hide full-screen konfirmasi tunai setelah 3 detik
  useEffect(() => {
    if (!cashSuccessTx) return;
    const timer = setTimeout(() => {
      setCashSuccessTx(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [cashSuccessTx]);

  const addItem = (menuId: string) => {
    setCart((prev) => ({
      ...prev,
      [menuId]: (prev[menuId] || 0) + 1,
    }));
  };

  const decrementItem = (menuId: string) => {
    setCart((prev) => {
      const nextQty = (prev[menuId] || 0) - 1;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[menuId];
        return copy;
      }
      return { ...prev, [menuId]: nextQty };
    });
  };

  const clearCart = () => {
    setCart({});
    setErrorMsg(null);
  };

  const cartEntries = menus
    .filter((m) => (cart[m.id] || 0) > 0)
    .map((m) => ({
      menu: m,
      quantity: cart[m.id],
      subtotal: m.price * cart[m.id],
    }));

  const totalAmount = cartEntries.reduce((sum, entry) => sum + entry.subtotal, 0);
  const totalItemsCount = cartEntries.reduce((sum, entry) => sum + entry.quantity, 0);

  const handleCheckout = async (paymentMethod: "QRIS" | "TUNAI") => {
    if (cartEntries.length === 0 || submitting) return;

    setSubmitting(paymentMethod);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethod,
          outletTag,
          items: cartEntries.map((entry) => ({
            menuItemId: entry.menu.id,
            quantity: entry.quantity,
          })),
        }),
      });

      const data = (await res.json()) as {
        transaction?: PosTransaction;
        error?: string;
      };

      if (!res.ok || !data.transaction) {
        throw new Error(data.error || "Gagal memproses transaksi.");
      }

      if (paymentMethod === "QRIS") {
        setPendingQrisTx(data.transaction);
        setQrisModalOpen(true);
      } else {
        // Tunai langsung LUNAS + potong BOM otomatis
        setCart({});
        setCashSuccessTx(data.transaction);
        playSuccessChime();
        speakIndonesian(
          `Pembayaran tunai berhasil, ${formatRupiahSpoken(
            data.transaction.expectedAmount
          )}.`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Terjadi kesalahan saat membuat transaksi."
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleQrisCompleteReset = useCallback(() => {
    setQrisModalOpen(false);
    setPendingQrisTx(null);
    setCart({});
  }, []);

  const porsiMenus = menus.filter((m) => m.category === "PORSI");
  const addonMenus = menus.filter((m) => m.category !== "PORSI");

  return (
    <div className="space-y-4">
      {/* Header Lokasi Gerobak & Panduan Cepat */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
            Kasir Cepat Lapangan (1-Tap)
          </h1>
          <p className="text-xs font-medium text-slate-500 sm:text-sm">
            Ketuk tombol porsi untuk menambahkan pesanan, lalu tekan{" "}
            <strong className="text-emerald-700">BAYAR QRIS</strong> atau{" "}
            <strong className="text-slate-800">BAYAR TUNAI</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <MapPin className="h-4 w-4 shrink-0 text-orange-600" />
          <label htmlFor="outlet-select" className="sr-only">
            Pilih Gerobak / Outlet
          </label>
          <select
            id="outlet-select"
            value={outletTag}
            onChange={(e) => handleOutletChange(e.target.value)}
            className="bg-transparent text-xs font-extrabold text-slate-800 outline-none sm:text-sm"
          >
            {OUTLET_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pendingQrisTx && !qrisModalOpen && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-xs font-bold sm:text-sm">
            <QrCode className="h-5 w-5 shrink-0 text-amber-600" />
            <span>
              Ada tagihan QRIS menunggu pembayaran:{" "}
              <strong className="font-mono">{pendingQrisTx.orderCode}</strong> (
              {formatRupiah(pendingQrisTx.expectedAmount)})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQrisModalOpen(true)}
            className="shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-amber-400 transition hover:bg-slate-800 active:scale-95"
          >
            Buka Layar QRIS
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main 2-Column Layout (Mobile-first stacked, Desktop split) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT: Menu 1-Tap Grid */}
        <div className="space-y-5 lg:col-span-8">
          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-36 animate-pulse rounded-3xl bg-slate-200"
                />
              ))}
            </div>
          ) : (
            <>
              {/* Porsi Utama */}
              <section>
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-600">
                    Paket Porsi Tahu Bulat
                  </h2>
                  <span className="text-xs font-semibold text-slate-400">
                    1 ketuk = +1 porsi
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  {porsiMenus.map((menu) => {
                    const qty = cart[menu.id] || 0;
                    const cardStyle =
                      CARD_ACCENTS[menu.accentColor] || CARD_ACCENTS.amber;
                    const badgeStyle =
                      PRICE_BADGE_ACCENTS[menu.accentColor] ||
                      PRICE_BADGE_ACCENTS.amber;

                    return (
                      <div
                        key={menu.id}
                        className={`relative flex min-h-[148px] flex-col justify-between rounded-3xl border-2 p-4 shadow-sm transition ${cardStyle} ${
                          qty > 0 ? "ring-4 ring-slate-900/15" : ""
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => addItem(menu.id)}
                          className="flex flex-1 flex-col items-start text-left active:scale-[0.98]"
                        >
                          <div className="flex w-full items-start justify-between gap-2">
                            <span
                              className={`rounded-xl px-3 py-1 text-base font-black shadow-sm sm:text-lg ${badgeStyle}`}
                            >
                              {formatRupiah(menu.price)}
                            </span>
                            {qty > 0 && (
                              <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-slate-950 px-2 text-sm font-black text-amber-400 shadow">
                                {qty}x
                              </span>
                            )}
                          </div>

                          <div className="mt-3 text-lg font-black leading-tight sm:text-xl">
                            {menu.name}
                          </div>
                          <div className="mt-0.5 text-xs font-bold opacity-80 sm:text-sm">
                            {menu.subtitle}
                          </div>
                        </button>

                        {qty > 0 && (
                          <div className="mt-3 flex items-center justify-end gap-2 border-t border-black/10 pt-2.5">
                            <button
                              type="button"
                              onClick={() => decrementItem(menu.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-slate-900 shadow-sm hover:bg-slate-100 active:scale-90"
                              aria-label={`Kurangi ${menu.name}`}
                            >
                              <Minus className="h-4 w-4 stroke-[3]" />
                            </button>
                            <span className="w-6 text-center text-base font-black">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => addItem(menu.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:scale-90"
                              aria-label={`Tambah ${menu.name}`}
                            >
                              <Plus className="h-4 w-4 stroke-[3]" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Tambahan / Add-ons */}
              {addonMenus.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-purple-600" />
                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-600">
                      Tambahan (Sotong &amp; Bumbu Ekstra)
                    </h2>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    {addonMenus.map((menu) => {
                      const qty = cart[menu.id] || 0;
                      const cardStyle =
                        CARD_ACCENTS[menu.accentColor] || CARD_ACCENTS.sky;
                      const badgeStyle =
                        PRICE_BADGE_ACCENTS[menu.accentColor] ||
                        PRICE_BADGE_ACCENTS.sky;

                      return (
                        <div
                          key={menu.id}
                          className={`relative flex min-h-[120px] flex-col justify-between rounded-3xl border-2 p-4 shadow-sm transition ${cardStyle} ${
                            qty > 0 ? "ring-4 ring-slate-900/15" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => addItem(menu.id)}
                            className="flex flex-1 flex-col items-start text-left active:scale-[0.98]"
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span
                                className={`rounded-xl px-2.5 py-1 text-sm font-black shadow-sm ${badgeStyle}`}
                              >
                                +{formatRupiah(menu.price)}
                              </span>
                              {qty > 0 && (
                                <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-slate-950 px-2 text-xs font-black text-amber-400">
                                  {qty}x
                                </span>
                              )}
                            </div>
                            <div className="mt-2.5 text-base font-black leading-tight sm:text-lg">
                              {menu.name}
                            </div>
                            <div className="mt-0.5 text-xs font-bold opacity-80">
                              {menu.subtitle}
                            </div>
                          </button>

                          {qty > 0 && (
                            <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-black/10 pt-2">
                              <button
                                type="button"
                                onClick={() => decrementItem(menu.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-slate-900 shadow-sm active:scale-90"
                              >
                                <Minus className="h-4 w-4 stroke-[3]" />
                              </button>
                              <span className="w-5 text-center text-sm font-black">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => addItem(menu.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm active:scale-90"
                              >
                                <Plus className="h-4 w-4 stroke-[3]" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* RIGHT: Ringkasan Pesanan & Tombol Bayar Besar */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-3xl border-2 border-slate-900 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-orange-600" />
                <h2 className="text-lg font-black text-slate-900">
                  Pesanan Aktif
                </h2>
                {totalItemsCount > 0 && (
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-black text-slate-950">
                    {totalItemsCount} item
                  </span>
                )}
              </div>

              {cartEntries.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="inline-flex items-center gap-1 rounded-xl bg-red-50 px-2.5 py-1.5 text-xs font-extrabold text-red-600 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>

            {/* Daftar Keranjang */}
            <div className="my-4 max-h-60 space-y-2.5 overflow-y-auto pr-1">
              {cartEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                  <p className="text-sm font-bold text-slate-500">
                    Belum ada menu dipilih
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Ketuk salah satu tombol porsi di sebelah kiri.
                  </p>
                </div>
              ) : (
                cartEntries.map(({ menu, quantity, subtotal }) => (
                  <div
                    key={menu.id}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-slate-900">
                        {menu.name}
                      </div>
                      <div className="text-xs font-semibold text-slate-500">
                        {quantity} × {formatRupiah(menu.price)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-slate-900">
                        {formatRupiah(subtotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => decrementItem(menu.id)}
                        className="rounded-lg bg-slate-200 p-1 text-slate-700 hover:bg-slate-300"
                        aria-label={`Kurangi ${menu.name}`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Running Total */}
            <div className="rounded-2xl bg-slate-950 p-4 text-white">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Total Tagihan
              </div>
              <div className="mt-1 text-4xl font-black tracking-tight text-amber-400">
                {formatRupiah(totalAmount)}
              </div>
            </div>

            {/* Tombol Pembayaran Utama */}
            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                disabled={totalAmount === 0 || submitting !== null}
                onClick={() => handleCheckout("QRIS")}
                className="flex w-full items-center justify-center gap-3 rounded-2xl bg-emerald-600 px-5 py-5 text-xl font-black text-white shadow-lg shadow-emerald-600/30 transition hover:bg-emerald-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
              >
                {submitting === "QRIS" ? (
                  <Loader2 className="h-7 w-7 animate-spin" />
                ) : (
                  <QrCode className="h-7 w-7" />
                )}
                <span>BAYAR QRIS</span>
              </button>

              <button
                type="button"
                disabled={totalAmount === 0 || submitting !== null}
                onClick={() => handleCheckout("TUNAI")}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-slate-900 bg-white px-5 py-3.5 text-base font-black text-slate-900 transition hover:bg-slate-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
              >
                {submitting === "TUNAI" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Banknote className="h-5 w-5 text-emerald-700" />
                )}
                <span>BAYAR TUNAI</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Quick Bar when Cart has items */}
      {totalAmount > 0 && !qrisModalOpen && !cashSuccessTx && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-slate-900 bg-white/95 p-3 shadow-2xl backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase text-slate-500">
                {totalItemsCount} Item • Total
              </div>
              <div className="text-xl font-black text-slate-950">
                {formatRupiah(totalAmount)}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleCheckout("TUNAI")}
                className="rounded-xl border-2 border-slate-900 bg-white px-3.5 py-3 text-sm font-black text-slate-900 active:scale-95"
              >
                TUNAI
              </button>
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleCheckout("QRIS")}
                className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-md active:scale-95"
              >
                <QrCode className="h-4 w-4" />
                BAYAR QRIS
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dynamic QRIS + Simulator + Full-Screen Status */}
      {pendingQrisTx && qrisModalOpen && (
        <QrisPaymentModal
          key={pendingQrisTx.id}
          transaction={pendingQrisTx}
          onCompleteReset={handleQrisCompleteReset}
          onDismiss={() => setQrisModalOpen(false)}
        />
      )}

      {/* Full-Screen Confirmation untuk Pembayaran Tunai */}
      {cashSuccessTx && (
        <div
          onClick={() => setCashSuccessTx(null)}
          className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-emerald-600 p-6 text-center text-white"
        >
          <div className="mb-5 flex h-28 w-28 items-center justify-center rounded-full bg-white text-emerald-600 shadow-2xl">
            <CheckCircle2 className="h-20 w-20 stroke-[2.5]" />
          </div>
          <div className="mb-2 rounded-full bg-emerald-800/60 px-4 py-1 text-sm font-bold uppercase">
            Pembayaran Tunai Diterima
          </div>
          <h2 className="text-4xl font-black sm:text-6xl">
            LUNAS - {formatRupiah(cashSuccessTx.expectedAmount)}
          </h2>
          <p className="mt-3 text-base font-bold text-emerald-100">
            Stok bahan baku (BOM) otomatis terpotong • {cashSuccessTx.orderCode}
          </p>
        </div>
      )}
    </div>
  );
}
