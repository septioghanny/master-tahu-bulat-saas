import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

export async function GET(request: NextRequest) {
  await connection();
  const statusFilter = request.nextUrl.searchParams.get("status") || "ALL";
  try {
    const todayStart = startOfToday();

    const [todayTransactions, filteredTransactions, anomalyLogs, rawMaterials] =
      await Promise.all([
        prisma.transaction.findMany({
          where: { createdAt: { gte: todayStart } },
          include: {
            items: {
              include: {
                menuItem: true,
              },
            },
          },
        }),
        prisma.transaction.findMany({
          where:
            statusFilter && statusFilter !== "ALL"
              ? { status: statusFilter }
              : undefined,
          orderBy: { createdAt: "desc" },
          take: 100,
          include: {
            items: true,
            anomalyLogs: true,
          },
        }),
        prisma.anomalyLog.findMany({
          orderBy: { createdAt: "desc" },
          take: 50,
          include: {
            transaction: {
              select: {
                paymentMethod: true,
                status: true,
                gatewayProvider: true,
              },
            },
          },
        }),
        prisma.rawMaterial.findMany(),
      ]);

    const paidToday = todayTransactions.filter((t) => t.status === "PAID");
    const omzetQrisHariIni = paidToday
      .filter((t) => t.paymentMethod === "QRIS")
      .reduce((sum, t) => sum + t.paidAmount, 0);
    const omzetTunaiHariIni = paidToday
      .filter((t) => t.paymentMethod === "TUNAI")
      .reduce((sum, t) => sum + t.paidAmount, 0);
    const totalOmzetHariIni = omzetQrisHariIni + omzetTunaiHariIni;

    const totalPorsiTerjual = paidToday.reduce((sum, t) => {
      return (
        sum +
        t.items.reduce(
          (acc, item) => acc + item.menuItem.portionCount * item.quantity,
          0
        )
      );
    }, 0);

    const totalTransaksiBerhasil = paidToday.length;

    const jumlahAnomaliHariIni = todayTransactions.filter(
      (t) => t.status === "ANOMALY_UNDERPAID" || t.status === "CANCELLED"
    ).length;

    const totalAnomaliUnderpaid = anomalyLogs.filter(
      (a) => a.anomalyType === "ANOMALY_UNDERPAID"
    ).length;

    const potensiKerugianDicegah = anomalyLogs
      .filter((a) => a.anomalyType === "ANOMALY_UNDERPAID")
      .reduce((sum, a) => sum + a.shortfallAmount, 0);

    const lowStockCount = rawMaterials.filter(
      (m) => m.currentStock <= m.minThreshold
    ).length;

    return NextResponse.json({
      kpi: {
        totalOmzetHariIni,
        omzetQrisHariIni,
        omzetTunaiHariIni,
        totalPorsiTerjual,
        totalTransaksiBerhasil,
        jumlahAnomaliHariIni,
        totalAnomaliUnderpaid,
        potensiKerugianDicegah,
        lowStockCount,
      },
      transactions: filteredTransactions,
      anomalyLogs,
    });
  } catch (error) {
    console.error("[GET /api/dashboard] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data dashboard pemilik." },
      { status: 500 }
    );
  }
}
