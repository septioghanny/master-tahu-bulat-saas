import { PrismaClient } from "@prisma/client";
import { generateDynamicQrisPayload } from "../src/lib/qris";
import { deductBomForPaidTransaction } from "../src/lib/bom";

const prisma = new PrismaClient();

async function main() {
  console.log("🚀 Memulai seeding database Master Tahu Bulat SaaS...");

  // Bersihkan data lama agar seed bersifat idempotent saat diulang
  await prisma.anomalyLog.deleteMany();
  await prisma.stockLog.deleteMany();
  await prisma.transactionItem.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.bomItem.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.rawMaterial.deleteMany();

  // 1. Seed Bahan Baku (Raw Materials)
  const rawMaterialsData = [
    {
      code: "TAHU_MENTAH",
      name: "Tahu Mentah",
      unit: "pcs",
      initialDailyStock: 1000,
      currentStock: 1000,
      minThreshold: 200,
      unitCost: 220,
    },
    {
      code: "MINYAK_GORENG",
      name: "Minyak Goreng",
      unit: "ml",
      initialDailyStock: 5000,
      currentStock: 5000,
      minThreshold: 1200,
      unitCost: 18,
    },
    {
      code: "BUMBU_TABUR",
      name: "Bumbu Tabur (Balado/Keju/BBQ)",
      unit: "gram",
      initialDailyStock: 1000,
      currentStock: 1000,
      minThreshold: 250,
      unitCost: 65,
    },
    {
      code: "KANTONG_KEMASAN",
      name: "Kantong Kemasan",
      unit: "pcs",
      initialDailyStock: 200,
      currentStock: 200,
      minThreshold: 50,
      unitCost: 150,
    },
    {
      code: "SOTONG_MENTAH",
      name: "Sotong Mentah",
      unit: "pcs",
      initialDailyStock: 150,
      currentStock: 150,
      minThreshold: 30,
      unitCost: 450,
    },
  ];

  const materialsByCode: Record<string, { id: string; name: string }> = {};
  for (const rm of rawMaterialsData) {
    const created = await prisma.rawMaterial.create({ data: rm });
    materialsByCode[rm.code] = { id: created.id, name: created.name };
    await prisma.stockLog.create({
      data: {
        rawMaterialId: created.id,
        changeAmount: rm.initialDailyStock,
        reason: "INITIAL_SEED",
        note: "Stok awal harian (pembukaan gerobak)",
      },
    });
  }

  // 2. Seed Menu Kasir Lapangan (1-Tap Presets + Add-ons)
  const menuDefinitions = [
    {
      code: "PORSI_5K",
      name: "Porsi Rp5.000",
      subtitle: "10 pcs Tahu Bulat + Bumbu",
      price: 5000,
      category: "PORSI",
      portionCount: 1,
      tahuCount: 10,
      accentColor: "amber",
      sortOrder: 1,
      bom: [
        { code: "TAHU_MENTAH", qty: 10 },
        { code: "MINYAK_GORENG", qty: 35 },
        { code: "BUMBU_TABUR", qty: 10 },
        { code: "KANTONG_KEMASAN", qty: 1 },
      ],
    },
    {
      code: "PORSI_10K",
      name: "Porsi Rp10.000",
      subtitle: "20 pcs Tahu Bulat + Bumbu",
      price: 10000,
      category: "PORSI",
      portionCount: 1,
      tahuCount: 20,
      accentColor: "orange",
      sortOrder: 2,
      bom: [
        { code: "TAHU_MENTAH", qty: 20 },
        { code: "MINYAK_GORENG", qty: 70 },
        { code: "BUMBU_TABUR", qty: 20 },
        { code: "KANTONG_KEMASAN", qty: 1 },
      ],
    },
    {
      code: "PORSI_15K",
      name: "Porsi Rp15.000",
      subtitle: "30 pcs Tahu Bulat + Bumbu",
      price: 15000,
      category: "PORSI",
      portionCount: 1,
      tahuCount: 30,
      accentColor: "rose",
      sortOrder: 3,
      bom: [
        { code: "TAHU_MENTAH", qty: 30 },
        { code: "MINYAK_GORENG", qty: 105 },
        { code: "BUMBU_TABUR", qty: 30 },
        { code: "KANTONG_KEMASAN", qty: 2 },
      ],
    },
    {
      code: "PORSI_20K",
      name: "Porsi Rp20.000",
      subtitle: "40 pcs Tahu Bulat + Bumbu",
      price: 20000,
      category: "PORSI",
      portionCount: 1,
      tahuCount: 40,
      accentColor: "emerald",
      sortOrder: 4,
      bom: [
        { code: "TAHU_MENTAH", qty: 40 },
        { code: "MINYAK_GORENG", qty: 140 },
        { code: "BUMBU_TABUR", qty: 40 },
        { code: "KANTONG_KEMASAN", qty: 2 },
      ],
    },
    {
      code: "ADDON_SOTONG",
      name: "Sotong Goreng",
      subtitle: "5 pcs Sotong Gurih",
      price: 5000,
      category: "ADDON",
      portionCount: 1,
      tahuCount: 0,
      accentColor: "sky",
      sortOrder: 5,
      bom: [
        { code: "SOTONG_MENTAH", qty: 5 },
        { code: "MINYAK_GORENG", qty: 25 },
        { code: "BUMBU_TABUR", qty: 5 },
        { code: "KANTONG_KEMASAN", qty: 1 },
      ],
    },
    {
      code: "ADDON_BUMBU",
      name: "Bumbu Ekstra",
      subtitle: "Balado / Keju / BBQ / Pedas",
      price: 2000,
      category: "ADDON",
      portionCount: 0,
      tahuCount: 0,
      accentColor: "purple",
      sortOrder: 6,
      bom: [{ code: "BUMBU_TABUR", qty: 15 }],
    },
  ];

  const menusByCode: Record<string, { id: string; name: string; price: number }> = {};

  for (const m of menuDefinitions) {
    const createdMenu = await prisma.menuItem.create({
      data: {
        code: m.code,
        name: m.name,
        subtitle: m.subtitle,
        price: m.price,
        category: m.category,
        portionCount: m.portionCount,
        tahuCount: m.tahuCount,
        accentColor: m.accentColor,
        sortOrder: m.sortOrder,
      },
    });

    menusByCode[m.code] = {
      id: createdMenu.id,
      name: createdMenu.name,
      price: createdMenu.price,
    };

    for (const b of m.bom) {
      await prisma.bomItem.create({
        data: {
          menuItemId: createdMenu.id,
          rawMaterialId: materialsByCode[b.code].id,
          quantityUsed: b.qty,
        },
      });
    }
  }

  // 3. Seed 5 Transaksi Historis Hari Ini (Termasuk 1 Kasus Anomali Bayar Kurang Rp1.000)
  const now = Date.now();
  const minutesAgo = (mins: number) => new Date(now - mins * 60 * 1000);

  const sampleTransactions = [
    {
      orderCode: "MTB-SEED-0001",
      paymentMethod: "QRIS",
      status: "PAID",
      outletTag: "Gerobak 01 - Alun-alun",
      gatewayProvider: "MIDTRANS",
      createdAt: minutesAgo(140),
      items: [
        { code: "PORSI_10K", qty: 1 },
        { code: "ADDON_BUMBU", qty: 1 },
      ],
      paidAmountOverride: null,
    },
    {
      orderCode: "MTB-SEED-0002",
      paymentMethod: "TUNAI",
      status: "PAID",
      outletTag: "Gerobak 01 - Alun-alun",
      gatewayProvider: "CASH",
      createdAt: minutesAgo(105),
      items: [{ code: "PORSI_15K", qty: 1 }],
      paidAmountOverride: null,
    },
    {
      orderCode: "MTB-SEED-0003",
      paymentMethod: "QRIS",
      status: "PAID",
      outletTag: "Gerobak 02 - Pasar Baru",
      gatewayProvider: "XENDIT",
      createdAt: minutesAgo(75),
      items: [
        { code: "PORSI_5K", qty: 2 },
        { code: "ADDON_SOTONG", qty: 1 },
      ],
      paidAmountOverride: null,
    },
    {
      orderCode: "MTB-SEED-0004",
      paymentMethod: "QRIS",
      status: "ANOMALY_UNDERPAID",
      outletTag: "Gerobak 01 - Alun-alun",
      gatewayProvider: "MIDTRANS",
      createdAt: minutesAgo(42),
      items: [{ code: "PORSI_10K", qty: 1 }],
      paidAmountOverride: 1000, // Kasus kecurangan klasik: nominal Rp10.000 tapi dibayar Rp1.000
    },
    {
      orderCode: "MTB-SEED-0005",
      paymentMethod: "QRIS",
      status: "PAID",
      outletTag: "Gerobak 01 - Alun-alun",
      gatewayProvider: "MIDTRANS",
      createdAt: minutesAgo(18),
      items: [{ code: "PORSI_20K", qty: 1 }],
      paidAmountOverride: null,
    },
  ];

  for (const sample of sampleTransactions) {
    const computedItems = sample.items.map((entry) => {
      const menu = menusByCode[entry.code];
      return {
        menuItemId: menu.id,
        menuName: menu.name,
        quantity: entry.qty,
        unitPrice: menu.price,
        subtotal: menu.price * entry.qty,
      };
    });

    const expectedAmount = computedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const paidAmount =
      sample.status === "PAID"
        ? expectedAmount
        : sample.paidAmountOverride ?? 0;

    const qrisPayload =
      sample.paymentMethod === "QRIS"
        ? generateDynamicQrisPayload({
            orderCode: sample.orderCode,
            amount: expectedAmount,
            outletTag: sample.outletTag,
          })
        : null;

    await prisma.$transaction(async (tx) => {
      const createdTx = await tx.transaction.create({
        data: {
          orderCode: sample.orderCode,
          paymentMethod: sample.paymentMethod,
          status: sample.status,
          expectedAmount,
          paidAmount,
          outletTag: sample.outletTag,
          qrisPayload,
          gatewayProvider: sample.gatewayProvider,
          gatewayRawPayload: JSON.stringify({
            order_id: sample.orderCode,
            transaction_status: sample.status === "PAID" ? "settlement" : "settlement_underpaid",
            gross_amount: String(paidAmount),
            expected_amount: String(expectedAmount),
            source: "SEED_SAMPLE",
          }),
          paidAt: sample.status === "PAID" ? sample.createdAt : null,
          createdAt: sample.createdAt,
          items: {
            create: computedItems,
          },
        },
      });

      if (sample.status === "PAID") {
        await deductBomForPaidTransaction(tx, createdTx.id);
      }

      if (sample.status === "ANOMALY_UNDERPAID") {
        await tx.anomalyLog.create({
          data: {
            transactionId: createdTx.id,
            orderCode: createdTx.orderCode,
            anomalyType: "ANOMALY_UNDERPAID",
            expectedAmount,
            actualAmount: paidAmount,
            shortfallAmount: expectedAmount - paidAmount,
            outletTag: sample.outletTag,
            description: `Percobaan bayar kurang terdeteksi! Tagihan Rp${expectedAmount.toLocaleString(
              "id-ID"
            )}, namun webhook menerima Rp${paidAmount.toLocaleString("id-ID")} (selisih Rp${(
              expectedAmount - paidAmount
            ).toLocaleString("id-ID")}).`,
            rawPayload: createdTx.gatewayRawPayload,
            createdAt: sample.createdAt,
          },
        });
      }
    });
  }

  console.log("✅ Seeding selesai: 5 bahan baku, 6 menu (dengan BOM), dan 5 transaksi historis siap dipakai.");
}

main()
  .catch((error) => {
    console.error("❌ Gagal menjalankan seed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
