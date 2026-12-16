import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

export async function GET() {
  await connection();
  try {
    const todayStart = startOfToday();

    const [materials, menuItems, todayPaidTx, recentLogs] = await Promise.all([
      prisma.rawMaterial.findMany({
        orderBy: { name: "asc" },
        include: {
          stockLogs: {
            where: { createdAt: { gte: todayStart } },
            orderBy: { createdAt: "desc" },
          },
        },
      }),
      prisma.menuItem.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        include: {
          bomItems: {
            include: {
              rawMaterial: true,
            },
          },
        },
      }),
      prisma.transaction.findMany({
        where: {
          status: "PAID",
          createdAt: { gte: todayStart },
        },
        include: {
          items: {
            include: {
              menuItem: true,
            },
          },
        },
      }),
      prisma.stockLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          rawMaterial: {
            select: { name: true, unit: true, code: true },
          },
        },
      }),
    ]);

    const omzetHariIni = todayPaidTx.reduce((sum, tx) => sum + tx.paidAmount, 0);
    const totalTransaksiLunas = todayPaidTx.length;
    const totalTahuTerjualPcs = todayPaidTx.reduce((sum, tx) => {
      return (
        sum +
        tx.items.reduce(
          (itemSum, item) => itemSum + item.menuItem.tahuCount * item.quantity,
          0
        )
      );
    }, 0);

    const enrichedMaterials = materials.map((mat) => {
      const usedToday = mat.stockLogs
        .filter((log) => log.reason === "SALE_BOM_DEDUCTION")
        .reduce((sum, log) => sum + Math.abs(log.changeAmount), 0);

      const restockedToday = mat.stockLogs
        .filter((log) => log.reason === "RESTOCK")
        .reduce((sum, log) => sum + log.changeAmount, 0);

      const isLowStock = mat.currentStock <= mat.minThreshold;
      const stockRatio =
        mat.initialDailyStock > 0
          ? Math.min(100, Math.round((mat.currentStock / mat.initialDailyStock) * 100))
          : 0;

      return {
        id: mat.id,
        code: mat.code,
        name: mat.name,
        unit: mat.unit,
        initialDailyStock: mat.initialDailyStock,
        currentStock: mat.currentStock,
        minThreshold: mat.minThreshold,
        unitCost: mat.unitCost,
        usedToday: Number(usedToday.toFixed(2)),
        restockedToday: Number(restockedToday.toFixed(2)),
        estimatedCostUsedToday: Math.round(usedToday * mat.unitCost),
        isLowStock,
        stockRatio,
        updatedAt: mat.updatedAt,
      };
    });

    const totalEstimatedHppToday = enrichedMaterials.reduce(
      (sum, m) => sum + m.estimatedCostUsedToday,
      0
    );

    return NextResponse.json({
      materials: enrichedMaterials,
      recipes: menuItems.map((menu) => ({
        id: menu.id,
        name: menu.name,
        subtitle: menu.subtitle,
        price: menu.price,
        category: menu.category,
        bom: menu.bomItems.map((b) => ({
          rawMaterialName: b.rawMaterial.name,
          quantityUsed: b.quantityUsed,
          unit: b.rawMaterial.unit,
        })),
      })),
      reconciliation: {
        omzetHariIni,
        totalTransaksiLunas,
        totalTahuTerjualPcs,
        totalEstimatedHppToday,
        estimatedGrossProfitToday: omzetHariIni - totalEstimatedHppToday,
        lowStockCount: enrichedMaterials.filter((m) => m.isLowStock).length,
      },
      recentLogs,
    });
  } catch (error) {
    console.error("[GET /api/inventory] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data inventori & BOM." },
      { status: 500 }
    );
  }
}

interface InventoryActionBody {
  rawMaterialId: string;
  action: "RESTOCK" | "ADJUST" | "SET_DAILY_OPENING";
  amount: number;
  note?: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as InventoryActionBody;
    const amount = Number(body.amount);

    if (!body.rawMaterialId || !Number.isFinite(amount) || amount < 0) {
      return NextResponse.json(
        { error: "Data bahan baku atau jumlah stok tidak valid." },
        { status: 400 }
      );
    }

    const material = await prisma.rawMaterial.findUnique({
      where: { id: body.rawMaterialId },
    });

    if (!material) {
      return NextResponse.json(
        { error: "Bahan baku tidak ditemukan." },
        { status: 404 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      if (body.action === "RESTOCK") {
        if (amount <= 0) {
          throw new Error("Jumlah restok harus lebih dari 0.");
        }
        const nextStock = Number((material.currentStock + amount).toFixed(2));
        const updated = await tx.rawMaterial.update({
          where: { id: material.id },
          data: {
            currentStock: nextStock,
            initialDailyStock: Number((material.initialDailyStock + amount).toFixed(2)),
          },
        });
        await tx.stockLog.create({
          data: {
            rawMaterialId: material.id,
            changeAmount: amount,
            reason: "RESTOCK",
            note: body.note?.trim() || `Penambahan stok harian (+${amount} ${material.unit})`,
          },
        });
        return updated;
      }

      if (body.action === "SET_DAILY_OPENING") {
        const diff = Number((amount - material.currentStock).toFixed(2));
        const updated = await tx.rawMaterial.update({
          where: { id: material.id },
          data: {
            initialDailyStock: amount,
            currentStock: amount,
          },
        });
        await tx.stockLog.create({
          data: {
            rawMaterialId: material.id,
            changeAmount: diff,
            reason: "DAILY_ADJUSTMENT",
            note: body.note?.trim() || `Set stok awal harian menjadi ${amount} ${material.unit}`,
          },
        });
        return updated;
      }

      // Default: ADJUST (stok opname fisik)
      const diff = Number((amount - material.currentStock).toFixed(2));
      const updated = await tx.rawMaterial.update({
        where: { id: material.id },
        data: {
          currentStock: amount,
        },
      });
      await tx.stockLog.create({
        data: {
          rawMaterialId: material.id,
          changeAmount: diff,
          reason: "DAILY_ADJUSTMENT",
          note:
            body.note?.trim() ||
            `Penyesuaian stok opname fisik (${material.currentStock} -> ${amount} ${material.unit})`,
        },
      });
      return updated;
    });

    return NextResponse.json({ ok: true, material: result });
  } catch (error) {
    console.error("[POST /api/inventory] Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memperbarui stok bahan baku.",
      },
      { status: 500 }
    );
  }
}
