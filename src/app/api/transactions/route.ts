import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateDynamicQrisPayload, generateOrderCode } from "@/lib/qris";
import { deductBomForPaidTransaction } from "@/lib/bom";

interface CreateTransactionItemInput {
  menuItemId: string;
  quantity: number;
}

interface CreateTransactionBody {
  items: CreateTransactionItemInput[];
  paymentMethod: "QRIS" | "TUNAI";
  outletTag?: string;
}

export async function GET(request: NextRequest) {
  await connection();
  const status = request.nextUrl.searchParams.get("status");
  const limitParam = Number(request.nextUrl.searchParams.get("limit") || "50");
  try {
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;

    const whereClause =
      status && status !== "ALL"
        ? { status }
        : undefined;

    const transactions = await prisma.transaction.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        items: true,
        anomalyLogs: true,
      },
    });

    return NextResponse.json({ transactions });
  } catch (error) {
    console.error("[GET /api/transactions] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat riwayat transaksi." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as CreateTransactionBody;

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Keranjang belanja kosong. Pilih minimal 1 menu." },
        { status: 400 }
      );
    }

    const paymentMethod = body.paymentMethod === "TUNAI" ? "TUNAI" : "QRIS";
    const outletTag =
      body.outletTag?.trim() ||
      process.env.NEXT_PUBLIC_DEFAULT_OUTLET ||
      "Gerobak 01 - Alun-alun";

    // Validasi item dari database agar harga tidak bisa dimanipulasi dari client
    const requestedIds = Array.from(new Set(body.items.map((i) => i.menuItemId)));
    const dbMenus = await prisma.menuItem.findMany({
      where: {
        id: { in: requestedIds },
        isActive: true,
      },
    });

    const menuMap = new Map(dbMenus.map((m) => [m.id, m]));
    const normalizedItems: Array<{
      menuItemId: string;
      menuName: string;
      quantity: number;
      unitPrice: number;
      subtotal: number;
    }> = [];

    for (const item of body.items) {
      const qty = Math.floor(Number(item.quantity));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const menu = menuMap.get(item.menuItemId);
      if (!menu) {
        return NextResponse.json(
          { error: `Menu dengan ID ${item.menuItemId} tidak ditemukan.` },
          { status: 400 }
        );
      }

      normalizedItems.push({
        menuItemId: menu.id,
        menuName: menu.name,
        quantity: qty,
        unitPrice: menu.price,
        subtotal: menu.price * qty,
      });
    }

    if (normalizedItems.length === 0) {
      return NextResponse.json(
        { error: "Jumlah item tidak valid." },
        { status: 400 }
      );
    }

    const expectedAmount = normalizedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const orderCode = generateOrderCode();
    const qrisPayload =
      paymentMethod === "QRIS"
        ? generateDynamicQrisPayload({
            orderCode,
            amount: expectedAmount,
            outletTag,
          })
        : null;

    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.transaction.create({
        data: {
          orderCode,
          paymentMethod,
          status: paymentMethod === "TUNAI" ? "PAID" : "PENDING",
          expectedAmount,
          paidAmount: paymentMethod === "TUNAI" ? expectedAmount : 0,
          outletTag,
          qrisPayload,
          gatewayProvider: paymentMethod === "TUNAI" ? "CASH" : "SIMULATOR",
          paidAt: paymentMethod === "TUNAI" ? new Date() : null,
          items: {
            create: normalizedItems,
          },
        },
        include: {
          items: true,
          anomalyLogs: true,
        },
      });

      let bomResult: {
        deducted: boolean;
        deductions: Array<{ materialName: string; amount: number; unit: string }>;
      } = { deducted: false, deductions: [] };

      if (paymentMethod === "TUNAI") {
        bomResult = await deductBomForPaidTransaction(tx, created.id);
      }

      const refreshed = await tx.transaction.findUnique({
        where: { id: created.id },
        include: {
          items: true,
          anomalyLogs: true,
        },
      });

      return { transaction: refreshed ?? created, bomResult };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("[POST /api/transactions] Error:", error);
    return NextResponse.json(
      { error: "Gagal membuat transaksi baru." },
      { status: 500 }
    );
  }
}
