import { NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  await connection();
  try {
    const items = await prisma.menuItem.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      include: {
        bomItems: {
          include: {
            rawMaterial: {
              select: {
                id: true,
                code: true,
                name: true,
                unit: true,
                currentStock: true,
                minThreshold: true,
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ items });
  } catch (error) {
    console.error("[GET /api/menu] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar menu." },
      { status: 500 }
    );
  }
}
