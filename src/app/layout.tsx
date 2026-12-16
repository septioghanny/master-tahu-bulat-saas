import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AppNavbar } from "@/components/AppNavbar";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Master Tahu Bulat SaaS — POS QRIS Dinamis, Stok BOM & Anti-Kecurangan",
  description:
    "Sistem Micro-ERP & Kasir Lapangan dengan Dynamic QRIS, Konfirmasi Suara (TTS), Pemotongan Stok BOM Otomatis, dan Deteksi Anomali Pembayaran untuk Master Tahu Bulat.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body
        className={`${geistSans.variable} ${geistMono.variable} min-h-screen bg-slate-100 text-slate-900 antialiased`}
      >
        <AppNavbar />
        <main className="mx-auto max-w-7xl px-3 pb-28 pt-4 sm:px-6 sm:pb-12">
          {children}
        </main>
      </body>
    </html>
  );
}
