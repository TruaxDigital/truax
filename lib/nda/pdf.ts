import { createHash } from "crypto"
import { readFile } from "fs/promises"
import path from "path"
import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib"
import { NDA_CONFIG, formatAgreementDate, formatAgreementDateTime } from "./config"
import { CONSENT_STATEMENT, agreementPlainText, buildAgreement } from "./content"

// Builds the fully signed NDA as a PDF: agreement text, both signatures,
// and a signing record that documents who signed, when, and from where.

export type NdaSignature =
  | { mode: "drawn"; png: Uint8Array }
  | { mode: "typed"; text: string }

export type NdaPdfInput = {
  documentId: string
  signedAt: Date
  signer: { name: string; email: string; company?: string | null; title?: string | null }
  signature: NdaSignature
  ipAddress: string | null
  userAgent: string | null
}

export type NdaPdfResult = {
  bytes: Uint8Array
  agreementHash: string
  counterparty: string
}

// The other party is the company when one is given, otherwise the person.
export function counterpartyName(signer: { name: string; company?: string | null }): string {
  const company = signer.company?.trim()
  return company ? company : signer.name.trim()
}

// ---------- assets ----------

const ASSET_DIR = path.join(process.cwd(), "lib", "nda", "assets")
const assetCache = new Map<string, Promise<Buffer>>()

function loadAsset(name: string): Promise<Buffer> {
  let cached = assetCache.get(name)
  if (!cached) {
    cached = readFile(path.join(ASSET_DIR, name))
    assetCache.set(name, cached)
  }
  return cached
}

// ---------- layout constants ----------

const PAGE_WIDTH = 612 // US Letter
const PAGE_HEIGHT = 792
const MARGIN_X = 60
const MARGIN_TOP = 60
const MARGIN_BOTTOM = 62
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2

const INK = rgb(0.11, 0.11, 0.15)
const MUTED = rgb(0.42, 0.42, 0.49)
const RULE = rgb(0.85, 0.86, 0.9)
const NEBULA = rgb(0x26 / 255, 0x24 / 255, 0x66 / 255)
const SKY = rgb(0x27 / 255, 0xaa / 255, 0xe1 / 255)
const PANEL = rgb(0.965, 0.97, 0.985)

const BODY_SIZE = 9.75
const BODY_LEADING = 14.2

// ---------- text helpers ----------

// Replace characters the font cannot draw so one unusual character in a
// name never breaks the document. Accented letters fall back to their base
// letter; anything else becomes "?".
function makeSanitizer(font: PDFFont) {
  const supported = new Set(font.getCharacterSet())
  return (text: string): string => {
    let out = ""
    for (const char of text.replace(/\s+/g, " ")) {
      if (supported.has(char.codePointAt(0)!)) {
        out += char
        continue
      }
      const base = char.normalize("NFKD").replace(/[̀-ͯ]/g, "")
      let replaced = ""
      for (const b of base) {
        replaced += supported.has(b.codePointAt(0)!) ? b : "?"
      }
      out += replaced || "?"
    }
    return out
  }
}

// Greedy word wrap. Words wider than the line are broken mid-word.
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ""
  const push = () => {
    if (line) lines.push(line)
    line = ""
  }
  for (const word of text.split(" ").filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate
      continue
    }
    push()
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      line = word
      continue
    }
    let chunk = ""
    for (const char of word) {
      if (font.widthOfTextAtSize(chunk + char, size) > maxWidth && chunk) {
        lines.push(chunk)
        chunk = char
      } else {
        chunk += char
      }
    }
    line = chunk
  }
  push()
  return lines.length ? lines : [""]
}

// ---------- generator ----------

export async function generateNdaPdf(input: NdaPdfInput): Promise<NdaPdfResult> {
  const counterparty = counterpartyName(input.signer)
  const effectiveDate = formatAgreementDate(input.signedAt)

  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)

  const [regularBytes, semiBoldBytes, scriptBytes, logoBytes, truaxSigBytes] = await Promise.all([
    loadAsset("WorkSans-Regular.ttf"),
    loadAsset("WorkSans-SemiBold.ttf"),
    loadAsset("MrsSaintDelafield-Regular.ttf"),
    loadAsset("truax-logo-black.png"),
    loadAsset("aaron-truax-signature.png"),
  ])

  const regular = await pdf.embedFont(regularBytes, { subset: true })
  const semiBold = await pdf.embedFont(semiBoldBytes, { subset: true })
  const script = await pdf.embedFont(scriptBytes, { subset: true })
  const logo = await pdf.embedPng(logoBytes)
  const truaxSignature = await pdf.embedPng(truaxSigBytes)

  const clean = makeSanitizer(regular)
  const cleanScript = makeSanitizer(script)

  // The agreement is built from sanitized names so the fingerprint matches
  // the text printed in the document.
  const agreement = buildAgreement({ counterparty: clean(counterparty), effectiveDate })
  const agreementHash = createHash("sha256").update(agreementPlainText(agreement)).digest("hex")

  // Throws when the uploaded signature is not a valid PNG.
  const signerSignatureImage =
    input.signature.mode === "drawn" ? await pdf.embedPng(input.signature.png) : null

  pdf.setTitle(`Mutual NDA: ${NDA_CONFIG.truaxLegalName} and ${clean(counterparty)}`)
  pdf.setAuthor(NDA_CONFIG.truaxLegalName)
  pdf.setSubject(`Mutual Non-Disclosure Agreement ${input.documentId}`)
  pdf.setCreator(NDA_CONFIG.pageUrl)
  pdf.setCreationDate(input.signedAt)
  pdf.setModificationDate(input.signedAt)

  let page: PDFPage = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  let y = PAGE_HEIGHT - MARGIN_TOP

  const newPage = () => {
    page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    y = PAGE_HEIGHT - MARGIN_TOP
  }
  const ensureSpace = (height: number) => {
    if (y - height < MARGIN_BOTTOM) newPage()
  }

  const drawParagraph = (
    text: string,
    opts: { font?: PDFFont; size?: number; leading?: number; indent?: number; color?: ReturnType<typeof rgb>; gapAfter?: number } = {},
  ) => {
    const font = opts.font ?? regular
    const size = opts.size ?? BODY_SIZE
    const leading = opts.leading ?? BODY_LEADING
    const indent = opts.indent ?? 0
    const lines = wrapText(text, font, size, CONTENT_WIDTH - indent)
    for (const line of lines) {
      ensureSpace(leading)
      y -= leading
      page.drawText(line, { x: MARGIN_X + indent, y, size, font, color: opts.color ?? INK })
    }
    y -= opts.gapAfter ?? 8
  }

  // ----- header (first page) -----
  const logoHeight = 19
  const logoWidth = (logo.width / logo.height) * logoHeight
  page.drawImage(logo, { x: MARGIN_X, y: y - logoHeight, width: logoWidth, height: logoHeight })

  const idLabel = "DOCUMENT ID"
  const idLabelSize = 6.5
  page.drawText(idLabel, {
    x: PAGE_WIDTH - MARGIN_X - regular.widthOfTextAtSize(idLabel, idLabelSize),
    y: y - 6,
    size: idLabelSize,
    font: regular,
    color: MUTED,
  })
  page.drawText(input.documentId, {
    x: PAGE_WIDTH - MARGIN_X - semiBold.widthOfTextAtSize(input.documentId, 9),
    y: y - 18,
    size: 9,
    font: semiBold,
    color: INK,
  })
  y -= logoHeight + 14
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1.5,
    color: SKY,
  })
  y -= 22

  // ----- title and body -----
  y -= 20
  page.drawText(agreement.title, { x: MARGIN_X, y, size: 20, font: semiBold, color: NEBULA })
  y -= 12

  drawParagraph(agreement.intro, { gapAfter: 14 })

  ensureSpace(24)
  y -= 12
  const recitalWidth = semiBold.widthOfTextAtSize(agreement.recitalHeading, 9.5)
  page.drawText(agreement.recitalHeading, {
    x: (PAGE_WIDTH - recitalWidth) / 2,
    y,
    size: 9.5,
    font: semiBold,
    color: NEBULA,
  })
  y -= 8

  for (const paragraph of agreement.recital) {
    drawParagraph(paragraph, { gapAfter: 9 })
  }

  const clauseIndent = 20
  agreement.clauses.forEach((clause, index) => {
    // Keep a clause's number with at least its first two lines.
    ensureSpace(BODY_LEADING * 2)
    page.drawText(`${index + 1}.`, {
      x: MARGIN_X,
      y: y - BODY_LEADING,
      size: BODY_SIZE,
      font: semiBold,
      color: NEBULA,
    })
    drawParagraph(clause, { indent: clauseIndent, gapAfter: 9 })
  })

  // ----- signature block -----
  const columnGap = 28
  const columnWidth = (CONTENT_WIDTH - columnGap) / 2
  const signatureAreaHeight = 50
  const blockHeight = 16 + signatureAreaHeight + 14 + 3 * 15 + 10
  ensureSpace(blockHeight + 16)
  y -= 14

  const blockTop = y
  const signedDate = formatAgreementDate(input.signedAt)

  const drawSignatureColumn = (
    x: number,
    party: string,
    signature: { image: PDFImage } | { text: string },
    rows: Array<[string, string]>,
  ) => {
    let cy = blockTop
    const partyLines = wrapText(party, semiBold, 10, columnWidth)
    cy -= 12
    page.drawText(partyLines[0], { x, y: cy, size: 10, font: semiBold, color: INK })

    const lineY = cy - 8 - signatureAreaHeight
    if ("image" in signature) {
      const maxW = columnWidth - 30
      const maxH = signatureAreaHeight - 4
      const scale = Math.min(maxW / signature.image.width, maxH / signature.image.height)
      const w = signature.image.width * scale
      const h = signature.image.height * scale
      page.drawImage(signature.image, { x: x + 6, y: lineY + 2, width: w, height: h })
    } else {
      let size = 30
      while (size > 12 && script.widthOfTextAtSize(signature.text, size) > columnWidth - 16) size -= 1
      page.drawText(signature.text, { x: x + 6, y: lineY + 9, size, font: script, color: INK })
    }
    page.drawLine({
      start: { x, y: lineY },
      end: { x: x + columnWidth, y: lineY },
      thickness: 0.75,
      color: INK,
    })
    cy = lineY - 10
    page.drawText("Signature", { x, y: cy, size: 7, font: regular, color: MUTED })

    for (const [label, value] of rows) {
      cy -= 15
      page.drawText(label, { x, y: cy, size: 8, font: regular, color: MUTED })
      const valueLine = wrapText(value || "", regular, 9.5, columnWidth - 34)[0]
      page.drawText(valueLine, { x: x + 34, y: cy, size: 9.5, font: regular, color: INK })
    }
    return cy
  }

  const leftBottom = drawSignatureColumn(
    MARGIN_X,
    NDA_CONFIG.truaxLegalName,
    { image: truaxSignature },
    [
      ["Name", NDA_CONFIG.truaxSignerName],
      ["Title", NDA_CONFIG.truaxSignerTitle],
      ["Date", signedDate],
    ],
  )
  const rightBottom = drawSignatureColumn(
    MARGIN_X + columnWidth + columnGap,
    clean(counterparty),
    signerSignatureImage
      ? { image: signerSignatureImage }
      : { text: cleanScript((input.signature as { text: string }).text) },
    [
      ["Name", clean(input.signer.name)],
      ["Title", clean(input.signer.title?.trim() || "")],
      ["Date", signedDate],
    ],
  )
  y = Math.min(leftBottom, rightBottom) - 26

  // ----- signing record -----
  const signerLine = [input.signer.name, input.signer.title, input.signer.company]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ")

  const recordRows: Array<[string, string]> = [
    ["Document ID", input.documentId],
    ["Signed", `${formatAgreementDateTime(input.signedAt)} (${input.signedAt.toISOString()})`],
    ["Signed by", signerLine],
    ["Email", input.signer.email],
    ["IP address", input.ipAddress || "Not recorded"],
    ["Browser", (input.userAgent || "Not recorded").slice(0, 220)],
    ["Signature method", input.signature.mode === "drawn" ? "Drawn on screen" : "Typed name"],
    ["Consent", CONSENT_STATEMENT],
    [
      "Truax signature",
      `Signed in advance by ${NDA_CONFIG.truaxSignerName}, ${NDA_CONFIG.truaxSignerTitle}, ${NDA_CONFIG.truaxLegalName}, and offered for countersignature at ${NDA_CONFIG.pageUrl.replace("https://", "")}.`,
    ],
    ["Agreement SHA-256", agreementHash],
  ]

  const recordPad = 14
  const labelWidth = 92
  const valueWidth = CONTENT_WIDTH - recordPad * 2 - labelWidth
  const recordSize = 8
  const recordLeading = 11
  const wrappedRows = recordRows.map(([label, value]) => ({
    label,
    lines: wrapText(clean(value), regular, recordSize, valueWidth),
  }))
  const recordHeight =
    recordPad + 16 + wrappedRows.reduce((sum, row) => sum + row.lines.length * recordLeading + 4, 0) + recordPad - 4

  ensureSpace(recordHeight)
  const boxTop = y
  page.drawRectangle({
    x: MARGIN_X,
    y: boxTop - recordHeight,
    width: CONTENT_WIDTH,
    height: recordHeight,
    color: PANEL,
    borderColor: RULE,
    borderWidth: 0.75,
  })
  page.drawRectangle({ x: MARGIN_X, y: boxTop - recordHeight, width: 3, height: recordHeight, color: SKY })

  let ry = boxTop - recordPad - 8
  page.drawText("SIGNING RECORD", { x: MARGIN_X + recordPad, y: ry, size: 8, font: semiBold, color: NEBULA })
  ry -= 8
  for (const row of wrappedRows) {
    ry -= 4
    row.lines.forEach((line, i) => {
      ry -= recordLeading
      if (i === 0) {
        page.drawText(row.label, { x: MARGIN_X + recordPad, y: ry, size: recordSize, font: regular, color: MUTED })
      }
      page.drawText(line, {
        x: MARGIN_X + recordPad + labelWidth,
        y: ry,
        size: recordSize,
        font: regular,
        color: INK,
      })
    })
  }
  y = boxTop - recordHeight

  // ----- footer on every page -----
  const pages = pdf.getPages()
  const footerLeft = clean(`${NDA_CONFIG.truaxLegalName}  |  Mutual Non-Disclosure Agreement  |  ${input.documentId}`)
  pages.forEach((p, index) => {
    const footerY = 36
    p.drawLine({
      start: { x: MARGIN_X, y: footerY + 12 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: footerY + 12 },
      thickness: 0.5,
      color: RULE,
    })
    p.drawText(footerLeft, { x: MARGIN_X, y: footerY, size: 7, font: regular, color: MUTED })
    const pageLabel = `Page ${index + 1} of ${pages.length}`
    p.drawText(pageLabel, {
      x: PAGE_WIDTH - MARGIN_X - regular.widthOfTextAtSize(pageLabel, 7),
      y: footerY,
      size: 7,
      font: regular,
      color: MUTED,
    })
  })

  const bytes = await pdf.save()
  return { bytes, agreementHash, counterparty }
}
