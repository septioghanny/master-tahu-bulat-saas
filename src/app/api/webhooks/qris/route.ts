import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { deductBomForPaidTransaction } from "@/lib/bom";
import { formatRupiah } from "@/lib/format";

/**
 * Webhook Pembayaran Dynamic QRIS
 * Kompatibel dengan payload standar:
 * - Midtrans: { order_id, gross_amount, transaction_status }
 * - Xendit:   { external_id / reference_id, amount / paid_amount, status }
 * - Sandbox Simulator internal
 *
 * ATURAN KETAT VERIFIKASI SERVER:
 * - Status HANYA menjadi 'PAID' jika (paid_amount === expected_amount).
 * - Jika (paid_amount < expected_amount) -> status 'ANOMALY_UNDERPAID' + catat AnomalyLog segera!
 * - BOM bahan baku HANYA dipotong ketika status menjadi 'PAID'.
 */

interface WebhookPayload {
  // Midtrans style
  order_id?: string;
  gross_amount?: string | number;
  transaction_status?: string;
  // Xendit style
  external_id?: string;
  reference_id?: string;
  amount?: string | number;
  paid_amount?: string | number;
  status?: string;
  // Generic / Simulator style
  orderCode?: string;
  transactionId?: string;
  provider?: string;
  reason?: string;
}

const CANCEL_STATUSES = new Set([
  "cancel",
  "cancelled",
  "canceled",
  "expire",
  "expired",
  "timeout",
  "deny",
  "failed",
]);

const PAID_STATUSES = new Set([
  "settlement",
  "capture",
  "paid",
  "succeeded",
  "success",
  "completed",
]);

const PENDING_STATUSES = new Set(["pending", "waiting", "unpaid"]);

export async function POST(request: NextRequest) {
  try {
    const rawBody = (await request.json()) as WebhookPayload;

    const identifier =
      rawBody.order_id ||
      rawBody.external_id ||
      rawBody.reference_id ||
      rawBody.orderCode ||
      rawBody.transactionId;

    if (!identifier) {
      return NextResponse.json(
        {
          error:
            "Payload webhook tidak valid: order_id / external_id / orderCode wajib diisi.",
        },
        { status: 400 }
      );
    }

    const existingTx = await prisma.transaction.findFirst({
      where: {
        OR: [{ orderCode: identifier }, { id: identifier }],
      },
      include: {
        items: true,
        anomalyLogs: true,
      },
    });

    if (!existingTx) {
      return NextResponse.json(
        { error: `Transaksi dengan kode ${identifier} tidak ditemukan.` },
        { status: 404 }
      );
    }

    // Idempotency: jika transaksi sudah berstatus terminal, kembalikan tanpa duplikasi mutasi/log
    if (existingTx.status === "PAID") {
      return NextResponse.json({
        ok: true,
        idempotent: true,
        status: existingTx.status,
        message: "Transaksi sudah tercatat LUNAS sebelumnya.",
        transaction: existingTx,
      });
    }

    if (
      existingTx.status === "CANCELLED" ||
      existingTx.status === "ANOMALY_UNDERPAID"
    ) {
      return NextResponse.json({
        ok: false,
        idempotent: true,
        status: existingTx.status,
        message: `Transaksi sudah berstatus final (${existingTx.status}).`,
        transaction: existingTx,
      });
    }

    const rawStatus = String(
      rawBody.transaction_status || rawBody.status || "settlement"
    )
      .trim()
      .toLowerCase();

    const gatewayProvider =
      rawBody.provider ||
      (rawBody.order_id
        ? "MIDTRANS"
        : rawBody.external_id || rawBody.reference_id
          ? "XENDIT"
          : "SIMULATOR");

    const rawPayloadStr = JSON.stringify(rawBody);

    // 0. Handle Pending notification dari gateway (jangan pernah tandai PAID saat masih pending)
    if (PENDING_STATUSES.has(rawStatus)) {
      return NextResponse.json({
        ok: true,
        status: "PENDING",
        message: "Transaksi masih menunggu pembayaran di payment gateway.",
        transaction: existingTx,
      });
    }

    // 1. Handle Batal / Timeout / Expired
    if (CANCEL_STATUSES.has(rawStatus)) {
      const updated = await prisma.$transaction(async (tx) => {
        const updatedTx = await tx.transaction.update({
          where: { id: existingTx.id },
          data: {
            status: "CANCELLED",
            paidAmount: 0,
            gatewayProvider,
            gatewayRawPayload: rawPayloadStr,
          },
          include: {
            items: true,
            anomalyLogs: true,
          },
        });

        await tx.anomalyLog.create({
          data: {
            transactionId: existingTx.id,
            orderCode: existingTx.orderCode,
            anomalyType: "CANCELLED_TIMEOUT",
            expectedAmount: existingTx.expectedAmount,
            actualAmount: 0,
            shortfallAmount: existingTx.expectedAmount,
            outletTag: existingTx.outletTag,
            description:
              rawBody.reason ||
              `Pembayaran QRIS dibatalkan atau kedaluwarsa (status gateway: ${rawStatus.toUpperCase()}). Stok bahan baku tidak dipotong.`,
            rawPayload: rawPayloadStr,
          },
        });

        return tx.transaction.findUnique({
          where: { id: updatedTx.id },
          include: { items: true, anomalyLogs: true },
        });
      });

      return NextResponse.json({
        ok: true,
        status: "CANCELLED",
        message: "Transaksi dibatalkan / timeout dan dicatat pada log.",
        transaction: updated,
      });
    }

    if (!PAID_STATUSES.has(rawStatus)) {
      return NextResponse.json(
        {
          error: `Status webhook tidak dikenali: ${rawStatus}.`,
        },
        { status: 400 }
      );
    }

    // 2. Parse nominal pembayaran aktual yang masuk dari Payment Gateway
    const rawAmountValue =
      rawBody.paid_amount ?? rawBody.gross_amount ?? rawBody.amount;

    if (
      rawAmountValue === undefined ||
      rawAmountValue === null ||
      String(rawAmountValue).trim() === ""
    ) {
      return NextResponse.json(
        { error: "Nominal pembayaran (paid_amount / gross_amount) wajib diisi." },
        { status: 400 }
      );
    }

    const paidAmount = Math.round(Number(rawAmountValue));

    if (!Number.isFinite(paidAmount) || paidAmount < 0) {
      return NextResponse.json(
        { error: "Nominal pembayaran (paid_amount / gross_amount) tidak valid." },
        { status: 400 }
      );
    }

    const expectedAmount = existingTx.expectedAmount;

    // 3. VALIDASI KETAT: paid_amount === expected_amount -> PAID + potong BOM otomatis
    if (paidAmount === expectedAmount) {
      const settled = await prisma.$transaction(async (tx) => {
        await tx.transaction.update({
          where: { id: existingTx.id },
          data: {
            status: "PAID",
            paidAmount,
            paidAt: new Date(),
            gatewayProvider,
            gatewayRawPayload: rawPayloadStr,
          },
        });

        const bomResult = await deductBomForPaidTransaction(tx, existingTx.id);

        const refreshed = await tx.transaction.findUnique({
          where: { id: existingTx.id },
          include: { items: true, anomalyLogs: true },
        });

        return { transaction: refreshed, bomResult };
      });

      return NextResponse.json({
        ok: true,
        status: "PAID",
        message: `Pembayaran QRIS valid dan LUNAS sebesar ${formatRupiah(paidAmount)}.`,
        transaction: settled.transaction,
        bomDeductions: settled.bomResult.deductions,
      });
    }

    // 4. DETEKSI KECURANGAN / BAYAR KURANG: paid_amount < expected_amount -> ANOMALY_UNDERPAID
    if (paidAmount < expectedAmount) {
      const shortfall = expectedAmount - paidAmount;

      const flagged = await prisma.$transaction(async (tx) => {
        await tx.transaction.update({
          where: { id: existingTx.id },
          data: {
            status: "ANOMALY_UNDERPAID",
            paidAmount,
            gatewayProvider,
            gatewayRawPayload: rawPayloadStr,
          },
        });

        await tx.anomalyLog.create({
          data: {
            transactionId: existingTx.id,
            orderCode: existingTx.orderCode,
            anomalyType: "ANOMALY_UNDERPAID",
            expectedAmount,
            actualAmount: paidAmount,
            shortfallAmount: shortfall,
            outletTag: existingTx.outletTag,
            description: `PERINGATAN KECURANGAN! Tagihan ${formatRupiah(
              expectedAmount
            )}, tetapi nominal masuk hanya ${formatRupiah(
              paidAmount
            )} (kurang ${formatRupiah(shortfall)}). Transaksi ditolak & stok tidak dipotong.`,
            rawPayload: rawPayloadStr,
          },
        });

        return tx.transaction.findUnique({
          where: { id: existingTx.id },
          include: { items: true, anomalyLogs: true },
        });
      });

      return NextResponse.json(
        {
          ok: false,
          status: "ANOMALY_UNDERPAID",
          alert: true,
          expectedAmount,
          paidAmount,
          shortfall,
          message: `PERINGATAN! Nominal tidak sesuai. Tagihan ${formatRupiah(
            expectedAmount
          )}, dibayar ${formatRupiah(paidAmount)}.`,
          transaction: flagged,
        },
        { status: 200 }
      );
    }

    // 5. Kasus nominal berlebih (paid_amount > expected_amount): tetap ditandai anomali ketat
    const overpaidDiff = paidAmount - expectedAmount;
    const mismatchTx = await prisma.$transaction(async (tx) => {
      await tx.transaction.update({
        where: { id: existingTx.id },
        data: {
          status: "ANOMALY_UNDERPAID",
          paidAmount,
          gatewayProvider,
          gatewayRawPayload: rawPayloadStr,
        },
      });

      await tx.anomalyLog.create({
        data: {
          transactionId: existingTx.id,
          orderCode: existingTx.orderCode,
          anomalyType: "AMOUNT_MISMATCH",
          expectedAmount,
          actualAmount: paidAmount,
          shortfallAmount: 0,
          outletTag: existingTx.outletTag,
          description: `Nominal berlebih tidak sesuai tagihan: tagihan ${formatRupiah(
            expectedAmount
          )}, dibayar ${formatRupiah(paidAmount)} (lebih ${formatRupiah(overpaidDiff)}).`,
          rawPayload: rawPayloadStr,
        },
      });

      return tx.transaction.findUnique({
        where: { id: existingTx.id },
        include: { items: true, anomalyLogs: true },
      });
    });

    return NextResponse.json({
      ok: false,
      status: "ANOMALY_UNDERPAID",
      alert: true,
      message: `Nominal tidak cocok: tagihan ${formatRupiah(expectedAmount)}, masuk ${formatRupiah(paidAmount)}.`,
      transaction: mismatchTx,
    });
  } catch (error) {
    console.error("[POST /api/webhooks/qris] Error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat memproses webhook QRIS." },
      { status: 500 }
    );
  }
}
