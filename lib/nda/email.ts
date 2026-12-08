import { NDA_CONFIG, formatAgreementDateTime } from "./config"

// Email templates for a completed NDA signing. Table layout and inline styles
// so they render the same across email clients (matches the contact emails).

// Dark-background wordmark hosted on Vercel Blob (same file the contact emails use)
const LOGO_URL =
  "https://yd7xw8j43d5hdlrd.public.blob.vercel-storage.com/truax-logo-dark-MwQyIuQ6NQEd4ppEEgHH0yWCH7x8et.png"

const FONT = "font-family:Arial,Helvetica,sans-serif;"

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function shell(title: string, preheader: string, body: string): string {
  return `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="light only" />
    <title>${title}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f2f2f7;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f2f7;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;box-shadow:0 4px 24px rgba(15,15,30,0.08);">
            <tr>
              <td style="background-color:#0a0a12;padding:32px 40px;text-align:center;border-radius:12px 12px 0 0;">
                <img src="${LOGO_URL}" alt="Truax Marketing" width="180" style="display:block;margin:0 auto;width:180px;max-width:70%;height:auto;border:0;" />
              </td>
            </tr>
            ${body}
            <tr>
              <td style="background-color:#0a0a12;padding:24px 40px;border-radius:0 0 12px 12px;">
                <p style="margin:0;color:#8b8b9a;font-size:12px;line-height:1.6;text-align:center;${FONT}">
                  ${escapeHtml(NDA_CONFIG.truaxBrandName)}<br />
                  Sent from the NDA page at truaxmarketing.com
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`
}

function detailRow(label: string, value: string): string {
  return `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #ececf2;${FONT}">
        <span style="display:block;color:#8b8b9a;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:4px;">${label}</span>
        <span style="display:block;color:#1a1a24;font-size:15px;font-weight:600;">${value}</span>
      </td>
    </tr>`
}

// Sent to the person who just signed. The signed PDF is attached.
export function buildSignerEmail(input: {
  name: string
  counterparty: string
  documentId: string
  signedAt: Date
}): string {
  const firstName = escapeHtml(input.name.trim().split(/\s+/)[0] || input.name)
  const body = `
    <tr>
      <td style="padding:40px 40px 8px;${FONT}">
        <span style="display:inline-block;background-color:#eef7fc;color:#2B3990;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:6px 12px;border-radius:999px;">Fully Signed</span>
        <h1 style="margin:16px 0 8px;color:#1a1a24;font-size:24px;">Your signed NDA is attached, ${firstName}.</h1>
        <p style="margin:0;color:#4a4a58;font-size:15px;line-height:1.6;">
          Both parties have signed the mutual non-disclosure agreement between
          <strong style="color:#1a1a24;">${escapeHtml(NDA_CONFIG.truaxLegalName)}</strong> and
          <strong style="color:#1a1a24;">${escapeHtml(input.counterparty)}</strong>.
          Keep the attached PDF for your records.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 40px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${detailRow("Document ID", escapeHtml(input.documentId))}
          ${detailRow("Signed", escapeHtml(formatAgreementDateTime(input.signedAt)))}
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 40px 36px;${FONT}">
        <p style="margin:0 0 16px;color:#4a4a58;font-size:15px;line-height:1.6;">
          Questions about the agreement? Reply to this email and it goes straight to ${escapeHtml(NDA_CONFIG.truaxSignerName)}.
        </p>
        <p style="margin:0;color:#4a4a58;font-size:15px;line-height:1.6;">Talk soon,<br /><strong style="color:#1a1a24;">${escapeHtml(NDA_CONFIG.truaxSignerName)}</strong><br />${escapeHtml(NDA_CONFIG.truaxSignerTitle)}, ${escapeHtml(NDA_CONFIG.truaxBrandName)}</p>
      </td>
    </tr>`
  return shell(
    "Your signed NDA with Truax Marketing",
    `Both signatures are on it. Document ${escapeHtml(input.documentId)}.`,
    body,
  )
}

// Sent to Truax when someone signs. The signed PDF is attached.
export function buildOwnerEmail(input: {
  name: string
  email: string
  company?: string | null
  title?: string | null
  documentId: string
  signedAt: Date
  ipAddress: string | null
  signatureMode: string
}): string {
  const email = escapeHtml(input.email)
  const body = `
    <tr>
      <td style="padding:36px 40px 8px;${FONT}">
        <span style="display:inline-block;background-color:#27AAE1;color:#0a0a12;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:6px 12px;border-radius:999px;">NDA Signed</span>
        <h1 style="margin:16px 0 4px;color:#1a1a24;font-size:22px;">${escapeHtml(input.name)} signed the mutual NDA</h1>
        <p style="margin:0;color:#6b6b7b;font-size:14px;">The fully signed PDF is attached. The signer got the same file.</p>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 40px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${detailRow("Name", escapeHtml(input.name))}
          ${detailRow("Email", `<a href="mailto:${email}" style="color:#2B3990;text-decoration:none;">${email}</a>`)}
          ${input.company ? detailRow("Company", escapeHtml(input.company)) : ""}
          ${input.title ? detailRow("Title", escapeHtml(input.title)) : ""}
          ${detailRow("Document ID", escapeHtml(input.documentId))}
          ${detailRow("Signed", escapeHtml(formatAgreementDateTime(input.signedAt)))}
          ${detailRow("Signature", input.signatureMode === "drawn" ? "Drawn on screen" : "Typed name")}
          ${detailRow("IP address", escapeHtml(input.ipAddress || "Not recorded"))}
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 40px 36px;">
        <a href="https://truaxmarketing.com/admin/ndas" style="display:inline-block;background-color:#27AAE1;color:#0a0a12;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:8px;${FONT}">View all signed NDAs</a>
      </td>
    </tr>`
  return shell(
    `NDA signed by ${escapeHtml(input.name)}`,
    `${escapeHtml(input.name)} signed. Document ${escapeHtml(input.documentId)}.`,
    body,
  )
}
