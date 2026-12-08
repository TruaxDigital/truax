import { NextResponse } from "next/server"
import { isAdminAuthenticated } from "@/lib/admin-auth"
import { getNdaPdf } from "@/lib/nda/db"

export const dynamic = "force-dynamic"

// Download one signed NDA. Admin session required.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await params
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId < 1) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const record = await getNdaPdf(numericId)
  if (!record) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  return new NextResponse(new Uint8Array(record.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Truax-Marketing-Mutual-NDA-${record.documentId}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  })
}
