export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(rounded)
    .replace(/\u00a0/g, "");
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 1,
  }).format(value);
}

export function startOfTodayWIB(): Date {
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const wibNow = new Date(Date.now() + wibOffsetMs);
  return new Date(
    Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), wibNow.getUTCDate()) -
      wibOffsetMs
  );
}

export function formatTimeWIB(dateInput: string | Date): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatDateTimeID(dateInput: string | Date): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/**
 * Mengubah angka nominal Rupiah menjadi teks Bahasa Indonesia alami untuk TTS.
 * Contoh: 10000 -> "sepuluh ribu rupiah"
 */
export function numberToIndonesianWords(n: number): string {
  const value = Math.floor(Math.abs(n));
  if (value === 0) return "nol";

  const satuan = [
    "",
    "satu",
    "dua",
    "tiga",
    "empat",
    "lima",
    "enam",
    "tujuh",
    "delapan",
    "sembilan",
    "sepuluh",
    "sebelas",
  ];

  const convert = (num: number): string => {
    if (num < 12) return satuan[num];
    if (num < 20) return `${convert(num - 10)} belas`;
    if (num < 100) {
      const puluhan = Math.floor(num / 10);
      const sisa = num % 10;
      return `${satuan[puluhan]} puluh${sisa > 0 ? ` ${convert(sisa)}` : ""}`;
    }
    if (num < 200) {
      const sisa = num - 100;
      return `seratus${sisa > 0 ? ` ${convert(sisa)}` : ""}`;
    }
    if (num < 1000) {
      const ratusan = Math.floor(num / 100);
      const sisa = num % 100;
      return `${satuan[ratusan]} ratus${sisa > 0 ? ` ${convert(sisa)}` : ""}`;
    }
    if (num < 2000) {
      const sisa = num - 1000;
      return `seribu${sisa > 0 ? ` ${convert(sisa)}` : ""}`;
    }
    if (num < 1_000_000) {
      const ribuan = Math.floor(num / 1000);
      const sisa = num % 1000;
      return `${convert(ribuan)} ribu${sisa > 0 ? ` ${convert(sisa)}` : ""}`;
    }
    if (num < 1_000_000_000) {
      const jutaan = Math.floor(num / 1_000_000);
      const sisa = num % 1_000_000;
      return `${convert(jutaan)} juta${sisa > 0 ? ` ${convert(sisa)}` : ""}`;
    }
    return String(num);
  };

  return convert(value).trim();
}

export function formatRupiahSpoken(amount: number): string {
  return `${numberToIndonesianWords(amount)} rupiah`;
}
