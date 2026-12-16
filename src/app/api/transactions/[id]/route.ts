import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const { id } = await context.params;
    const transaction = await prisma.transaction.findFirst({
      where: {
        OR: [{ id }, { orderCode: id }],
      },
      include: {
        items: true,
        anomalyLogs: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!transaction) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ transaction });
  } catch (error) {
    console.error("[GET /api/transactions/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal memeriksa status transaksi." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { action?: string; reason?: string };

    if (body.action !== "CANCEL") {
      return NextResponse.json(
        { error: "Aksi tidak valid. Gunakan action: 'CANCEL'." },
        { status: 400 }
      );
    }

    const existing = await prisma.transaction.findFirst({
      where: {
        OR: [{ id }, { orderCode: id }],
      },
      include: {
        items: true,
        anomalyLogs: true,
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }

    if (existing.status !== "PENDING") {
      return NextResponse.json(
        {
          error: `Transaksi berstatus ${existing.status} tidak dapat dibatalkan.`,
          transaction: existing,
        },
        { status: 409 }
      );
    }

    const cancelled = await prisma.$transaction(async (tx) => {
      await tx.transaction.update({
        where: { id: existing.id },
        data: {
          status: "CANCELLED",
          paidAmount: 0,
        },
      });

      await tx.anomalyLog.create({
        data: {
          transactionId: existing.id,
          orderCode: existing.orderCode,
          anomalyType: "CANCELLED_TIMEOUT",
          expectedAmount: existing.expectedAmount,
          actualAmount: 0,
          shortfallAmount: existing.expectedAmount,
          outletTag: existing.outletTag,
          description:
            body.reason?.trim() ||
            "Transaksi QRIS dibatalkan oleh kasir sebelum pembayaran masuk. Stok bahan baku tidak dipotong.",
        },
      });

      return tx.transaction.findUnique({
        where: { id: existing.id },
        include: {
          items: true,
          anomalyLogs: true,
        },
      });
    });

    return NextResponse.json({ ok: true, transaction: cancelled });
  } catch (error) {
    console.error("[PATCH /api/transactions/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal membatalkan transaksi." },
      { status: 500 }
    );
  }
}
