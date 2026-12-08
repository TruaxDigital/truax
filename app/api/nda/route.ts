import { randomBytes } from "crypto"
import { NextResponse } from "next/server"
import { Resend } from "resend"
import { z } from "zod"
import { NDA_CONFIG } from "@/lib/nda/config"
import { countRecentNdasFromIp, insertNda, updateNdaEmailStatus } from "@/lib/nda/db"
import { buildOwnerEmail, buildSignerEmail } from "@/lib/nda/email"
import { counterpartyName, generateNdaPdf, type NdaSignature } from "@/lib/nda/pdf"

// PDF generation reads font and image files from disk, so this must run on Node.
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PNG_PREFIX = "data:image/png;base64,"
const MAX_SIGNATURE_CHARS = 600_000 // about 450 KB of image data

const requestSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(100),
  email: z.string().trim().email("Enter a valid email address").max(200),
  company: z.string().trim().max(120).optional().default(""),
  title: z.string().trim().max(100).optional().default(""),
  consent: z.literal(true, { errorMap: () => ({ message: "Check the box to agree before signing" }) }),
  signature: z.discriminatedUnion("mode", [
    z.object({
      mode: z.literal("drawn"),
      dataUrl: z
        .string()
        .max(MAX_SIGNATURE_CHARS, "That signature image is too large. Clear it and sign again.")
        .refine((value) => value.startsWith(PNG_PREFIX), "Signature image is not valid"),
    }),
    z.object({
      mode: z.literal("typed"),
      text: z.string().trim().min(2, "Type your name to sign").max(80),
    }),
  ]),
  // Honeypot. Real people never see or fill this field.
  website: z.string().max(0).optional().default(""),
})

// Unambiguous characters only, so an ID is easy to read back over the phone.
const ID_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

function createDocumentId(signedAt: Date): string {
  const datePart = signedAt.toISOString().slice(0, 10).replace(/-/g, "")
  const random = Array.from(randomBytes(6), (byte) => ID_ALPHABET[byte % ID_ALPHABET.length]).join("")
  return `NDA-${datePart}-${random}`
}

function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) return forwarded.split(",")[0].trim() || null
  return request.headers.get("x-real-ip")
}

export async function POST(request: Request) {
  let json: unknown
  try {
    json = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  }

  const parsed = requestSchema.safeParse(json)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    // A filled honeypot gets a generic answer.
    const message = first?.path[0] === "website" ? "Invalid request" : first?.message || "Check the form and try again"
    return NextResponse.json({ error: message }, { status: 400 })
  }
  const data = parsed.data

  const ipAddress = clientIp(request)
  const userAgent = request.headers.get("user-agent")

  // Basic abuse guard. If the database is unreachable, let the signing through.
  if (ipAddress) {
    try {
      const recent = await countRecentNdasFromIp(ipAddress)
      if (recent >= NDA_CONFIG.maxSigningsPerIpPerHour) {
        return NextResponse.json(
          { error: "Too many signings from this connection. Try again in an hour or email us." },
          { status: 429 },
        )
      }
    } catch (error) {
      console.error("NDA: rate limit check failed", error)
    }
  }

  const signature: NdaSignature =
    data.signature.mode === "drawn"
      ? { mode: "drawn", png: Buffer.from(data.signature.dataUrl.slice(PNG_PREFIX.length), "base64") }
      : { mode: "typed", text: data.signature.text }

  const signedAt = new Date()
  const documentId = createDocumentId(signedAt)
  const signer = { name: data.name, email: data.email, company: data.company, title: data.title }

  // 1. Build the signed PDF.
  let pdfBytes: Uint8Array
  let agreementHash: string
  try {
    const result = await generateNdaPdf({ documentId, signedAt, signer, signature, ipAddress, userAgent })
    pdfBytes = result.bytes
    agreementHash = result.agreementHash
  } catch (error) {
    console.error("NDA: PDF generation failed", error)
    const badImage = signature.mode === "drawn"
    return NextResponse.json(
      {
        error: badImage
          ? "We could not read that signature. Clear it and sign again, or type your name instead."
          : "We could not create the signed document. Please try again.",
      },
      { status: badImage ? 400 : 500 },
    )
  }

  // 2. Save the durable record first, so a bounced email never loses a signing.
  let recordId: number | null = null
  try {
    recordId = await insertNda({
      documentId,
      signerName: data.name,
      signerEmail: data.email,
      signerCompany: data.company,
      signerTitle: data.title,
      signatureMode: signature.mode,
      ipAddress,
      userAgent,
      agreementHash,
      pdf: pdfBytes,
      signedAt,
    })
  } catch (error) {
    console.error("NDA: failed to save signing to database", error)
  }

  // 3. Email the signed PDF to both parties. Each send stands alone.
  const filename = `Truax-Marketing-Mutual-NDA-${documentId}.pdf`
  const attachment = { filename, content: Buffer.from(pdfBytes) }
  const counterparty = counterpartyName(signer)
  let ownerEmailSent = false
  let signerEmailSent = false

  const apiKey = process.env.RESEND_API_KEY
  if (apiKey) {
    const resend = new Resend(apiKey)

    try {
      const { error } = await resend.emails.send({
        from: NDA_CONFIG.fromAddress,
        to: [NDA_CONFIG.ownerEmail],
        replyTo: data.email,
        subject: `NDA signed: ${data.name}${data.company ? `, ${data.company}` : ""} (${documentId})`,
        html: buildOwnerEmail({
          name: data.name,
          email: data.email,
          company: data.company,
          title: data.title,
          documentId,
          signedAt,
          ipAddress,
          signatureMode: signature.mode,
        }),
        attachments: [attachment],
      })
      if (error) console.error("NDA: owner email failed", error)
      else ownerEmailSent = true
    } catch (error) {
      console.error("NDA: owner email threw", error)
    }

    try {
      const { error } = await resend.emails.send({
        from: NDA_CONFIG.fromAddress,
        to: [data.email],
        replyTo: NDA_CONFIG.ownerEmail,
        subject: `Your signed NDA with ${NDA_CONFIG.truaxBrandName}`,
        html: buildSignerEmail({ name: data.name, counterparty, documentId, signedAt }),
        attachments: [attachment],
      })
      if (error) console.error("NDA: signer email failed", error)
      else signerEmailSent = true
    } catch (error) {
      console.error("NDA: signer email threw", error)
    }
  } else {
    console.error("NDA: RESEND_API_KEY is not set, skipping emails")
  }

  if (recordId !== null) {
    try {
      await updateNdaEmailStatus(recordId, {
        signer: signerEmailSent ? "sent" : "failed",
        owner: ownerEmailSent ? "sent" : "failed",
      })
    } catch (error) {
      console.error("NDA: failed to update email status", error)
    }
  }

  // Truax must hold a copy (database row or inbox) for the signing to count.
  if (recordId === null && !ownerEmailSent) {
    return NextResponse.json(
      { error: "We could not record your signature. Please try again or email aaron@truaxmarketing.com." },
      { status: 500 },
    )
  }

  // The signer always gets the PDF back in the response, so they can
  // download it right away even if their email is slow or bounces.
  return NextResponse.json({
    documentId,
    filename,
    emailed: signerEmailSent,
    pdfBase64: Buffer.from(pdfBytes).toString("base64"),
  })
}
