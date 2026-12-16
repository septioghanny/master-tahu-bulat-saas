/**
 * Generator Dynamic QRIS Payload (EMVCo MPM Format)
 * Mengunci nominal transaksi & Order Code unik ke dalam string QR
 * sehingga pelanggan tidak dapat mengetik nominal manual di aplikasi e-wallet.
 */

function tlv(tag: string, value: string): string {
  const len = value.length.toString().padStart(2, "0");
  return `${tag}${len}${value}`;
}

function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function formatTerminalId(outletTag?: string): string {
  if (!outletTag) return "GEROBAK01";
  const cleaned = outletTag
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 20);
  return cleaned || "GEROBAK01";
}

export function generateDynamicQrisPayload(params: {
  orderCode: string;
  amount: number;
  outletTag?: string;
  merchantName?: string;
  merchantCity?: string;
}): string {
  const {
    orderCode,
    amount,
    outletTag,
    merchantName = "MASTER TAHU BULAT",
    merchantCity = "BANDUNG",
  } = params;

  // Tag 26: Merchant Account Info (QRIS Indonesia Sandbox)
  const merchantAccount =
    tlv("00", "ID.CO.QRIS.WWW") +
    tlv("01", "936009143000123456") +
    tlv("02", "ID2026000012345") +
    tlv("03", "UMI");

  // Tag 62: Additional Data Field Template (Reference / Order ID unik + Terminal ID gerobak)
  const additionalData =
    tlv("01", orderCode.slice(0, 25)) + tlv("07", formatTerminalId(outletTag));

  const payloadWithoutCrc =
    tlv("00", "01") + // Payload Format Indicator
    tlv("01", "12") + // Point of Initiation Method: 12 = Dynamic QR
    tlv("26", merchantAccount) +
    tlv("52", "5814") + // MCC: Fast Food Restaurants
    tlv("53", "360") + // Currency: IDR (360)
    tlv("54", String(Math.round(amount))) + // Locked Transaction Amount
    tlv("58", "ID") + // Country Code
    tlv("59", merchantName.slice(0, 25)) +
    tlv("60", merchantCity.slice(0, 15)) +
    tlv("62", additionalData) +
    "6304"; // CRC tag + length

  const checksum = crc16Ccitt(payloadWithoutCrc);
  return `${payloadWithoutCrc}${checksum}`;
}

export function generateOrderCode(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const timePart = `${String(now.getHours()).padStart(2, "0")}${String(
    now.getMinutes()
  ).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
  return `MTB-${y}${m}${d}-${timePart}-${rand}`;
}
