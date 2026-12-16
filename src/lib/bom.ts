import { Prisma } from "@prisma/client";

/**
 * Memotong stok bahan baku berdasarkan BOM (Bill of Materials) untuk satu transaksi.
 * HANYA dipanggil ketika status transaksi menjadi 'PAID', dan dilindungi oleh flag `bomDeducted`
 * agar tidak pernah terpotong dua kali (idempotent).
 */
export async function deductBomForPaidTransaction(
  tx: Prisma.TransactionClient,
  transactionId: string
): Promise<{ deducted: boolean; deductions: Array<{ materialName: string; amount: number; unit: string }> }> {
  const transaction = await tx.transaction.findUnique({
    where: { id: transactionId },
    include: {
      items: {
        include: {
          menuItem: {
            include: {
              bomItems: {
                include: {
                  rawMaterial: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!transaction || transaction.bomDeducted) {
    return { deducted: false, deductions: [] };
  }

  // Agregasi kebutuhan tiap bahan baku untuk transaksi ini
  const aggregate = new Map<
    string,
    { rawMaterialId: string; materialName: string; unit: string; totalUsed: number }
  >();

  for (const item of transaction.items) {
    for (const bom of item.menuItem.bomItems) {
      const used = bom.quantityUsed * item.quantity;
      const existing = aggregate.get(bom.rawMaterialId);
      if (existing) {
        existing.totalUsed += used;
      } else {
        aggregate.set(bom.rawMaterialId, {
          rawMaterialId: bom.rawMaterialId,
          materialName: bom.rawMaterial.name,
          unit: bom.rawMaterial.unit,
          totalUsed: used,
        });
      }
    }
  }

  const deductions: Array<{ materialName: string; amount: number; unit: string }> = [];

  for (const entry of aggregate.values()) {
    const material = await tx.rawMaterial.findUnique({
      where: { id: entry.rawMaterialId },
    });
    if (!material) continue;

    const nextStock = Math.max(0, Number((material.currentStock - entry.totalUsed).toFixed(2)));

    await tx.rawMaterial.update({
      where: { id: entry.rawMaterialId },
      data: {
        currentStock: nextStock,
      },
    });

    await tx.stockLog.create({
      data: {
        rawMaterialId: entry.rawMaterialId,
        changeAmount: -entry.totalUsed,
        reason: "SALE_BOM_DEDUCTION",
        referenceId: transaction.orderCode,
        note: `Pemotongan otomatis BOM dari transaksi LUNAS ${transaction.orderCode}`,
      },
    });

    deductions.push({
      materialName: entry.materialName,
      amount: entry.totalUsed,
      unit: entry.unit,
    });
  }

  await tx.transaction.update({
    where: { id: transaction.id },
    data: { bomDeducted: true },
  });

  return { deducted: true, deductions };
}
