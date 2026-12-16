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
