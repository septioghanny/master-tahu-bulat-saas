"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Store,
  Package,
  BarChart3,
  Volume2,
  CheckCircle2,
  Flame,
} from "lucide-react";
import { unlockAndTestSpeaker } from "@/lib/speech";

const NAV_ITEMS = [
  { href: "/", label: "Kasir POS", icon: Store },
  { href: "/inventory", label: "Stok & BOM", icon: Package },
  { href: "/dashboard", label: "Dashboard Owner", icon: BarChart3 },
];

export function AppNavbar() {
  const pathname = usePathname();
  const [speakerReady, setSpeakerReady] = useState(false);

  const handleTestSpeaker = () => {
    const ok = unlockAndTestSpeaker();
    if (ok) {
      setSpeakerReady(true);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950 text-white shadow-lg">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-6">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 shadow-md">
            <Flame className="h-6 w-6 fill-slate-950" />
          </div>
          <div>
            <div className="text-base font-extrabold leading-tight tracking-tight text-amber-400 sm:text-lg">
              Master Tahu Bulat
            </div>
            <div className="text-[11px] font-medium text-slate-400">
              POS QRIS Dinamis &amp; Micro-ERP
            </div>
          </div>
        </Link>

        {/* Nav Links */}
        <nav className="order-3 flex w-full items-center gap-1.5 overflow-x-auto sm:order-2 sm:w-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-bold transition sm:flex-initial ${
                  active
                    ? "bg-amber-400 text-slate-950 shadow-sm"
                    : "bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Tes Suara Speaker Button (Unlock Browser TTS Permission) */}
        <button
          type="button"
          onClick={handleTestSpeaker}
          className={`order-2 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition active:scale-95 sm:order-3 sm:text-sm ${
            speakerReady
              ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
              : "border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
          }`}
          title="Klik untuk mengaktifkan & menguji suara konfirmasi pembayaran QRIS"
        >
          {speakerReady ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <Volume2 className="h-4 w-4 text-amber-300" />
          )}
          <span>{speakerReady ? "Suara Aktif" : "Tes Suara Speaker"}</span>
        </button>
      </div>
    </header>
  );
}
