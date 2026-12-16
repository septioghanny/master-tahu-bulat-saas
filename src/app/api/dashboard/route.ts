import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { startOfTodayWIB } from "@/lib/format";

export async function GET(request: NextRequest) {
  await connection();
  const statusFilter = request.nextUrl.searchParams.get("status") || "ALL";
  const outletFilter = request.nextUrl.searchParams.get("outlet") || "ALL";
  try {
    const todayStart = startOfTodayWIB();
    const outletWhere =
      outletFilter && outletFilter !== "ALL"
        ? { outletTag: outletFilter }
        : undefined;

    const txWhere = {
      ...(statusFilter && statusFilter !== "ALL" ? { status: statusFilter } : {}),
      ...(outletWhere ?? {}),
    };

    const [todayTransactions, filteredTransactions, anomalyLogs, rawMaterials, allOutletRows] =
      await Promise.all([
        prisma.transaction.findMany({
          where: {
            createdAt: { gte: todayStart },
            ...(outletWhere ?? {}),
          },
          include: {
            items: {
              include: {
                menuItem: true,
              },
            },
          },
        }),
        prisma.transaction.findMany({
          where: Object.keys(txWhere).length > 0 ? txWhere : undefined,
          orderBy: { createdAt: "desc" },
          take: 100,
          include: {
            items: true,
            anomalyLogs: true,
          },
        }),
        prisma.anomalyLog.findMany({
          where: outletWhere,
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
        prisma.transaction.findMany({
          select: { outletTag: true },
          distinct: ["outletTag"],
          orderBy: { outletTag: "asc" },
        }),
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
      outlets: allOutletRows.map((row) => row.outletTag),
    });
  } catch (error) {
    console.error("[GET /api/dashboard] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data dashboard pemilik." },
      { status: 500 }
    );
  }
}
