import { pool } from "@/lib/db"

// Storage for signed NDAs. The signed PDF itself is kept in the row, so the
// database is the durable record even if an email bounces.

export type NdaRecord = {
  id: number
  document_id: string
  signer_name: string
  signer_email: string
  signer_company: string | null
  signer_title: string | null
  signature_mode: string
  ip_address: string | null
  agreement_hash: string
  signer_email_status: string
  owner_email_status: string
  signed_at: string
}

// Create the table on first use so there is no manual migration step.
let tableReady: Promise<void> | null = null

function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS nda_signatures (
           id SERIAL PRIMARY KEY,
           document_id TEXT UNIQUE NOT NULL,
           signer_name TEXT NOT NULL,
           signer_email TEXT NOT NULL,
           signer_company TEXT,
           signer_title TEXT,
           signature_mode TEXT NOT NULL,
           ip_address TEXT,
           user_agent TEXT,
           agreement_hash TEXT NOT NULL,
           pdf BYTEA NOT NULL,
           signer_email_status TEXT NOT NULL DEFAULT 'pending',
           owner_email_status TEXT NOT NULL DEFAULT 'pending',
           signed_at TIMESTAMPTZ NOT NULL DEFAULT now()
         )`,
      )
      .then(() => undefined)
      .catch((error) => {
        // Let the next request try again instead of caching the failure.
        tableReady = null
        throw error
      })
  }
  return tableReady
}

export async function insertNda(input: {
  documentId: string
  signerName: string
  signerEmail: string
  signerCompany?: string | null
  signerTitle?: string | null
  signatureMode: string
  ipAddress: string | null
  userAgent: string | null
  agreementHash: string
  pdf: Uint8Array
  signedAt: Date
}): Promise<number> {
  await ensureTable()
  const result = await pool.query<{ id: number }>(
    `INSERT INTO nda_signatures
       (document_id, signer_name, signer_email, signer_company, signer_title,
        signature_mode, ip_address, user_agent, agreement_hash, pdf, signed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [
      input.documentId,
      input.signerName,
      input.signerEmail,
      input.signerCompany || null,
      input.signerTitle || null,
      input.signatureMode,
      input.ipAddress,
      input.userAgent,
      input.agreementHash,
      Buffer.from(input.pdf),
      input.signedAt,
    ],
  )
  return result.rows[0].id
}

export async function updateNdaEmailStatus(
  id: number,
  status: { signer: string; owner: string },
): Promise<void> {
  await pool.query(
    `UPDATE nda_signatures SET signer_email_status = $1, owner_email_status = $2 WHERE id = $3`,
    [status.signer, status.owner, id],
  )
}

// How many NDAs one IP address signed in the last hour (basic abuse guard).
export async function countRecentNdasFromIp(ipAddress: string): Promise<number> {
  await ensureTable()
  const result = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM nda_signatures
     WHERE ip_address = $1 AND signed_at > now() - interval '1 hour'`,
    [ipAddress],
  )
  return Number(result.rows[0].count)
}

// All signed NDAs, newest first, without the PDF bytes.
export async function getNdas(): Promise<NdaRecord[]> {
  await ensureTable()
  const result = await pool.query<NdaRecord>(
    `SELECT id, document_id, signer_name, signer_email, signer_company, signer_title,
            signature_mode, ip_address, agreement_hash, signer_email_status,
            owner_email_status, signed_at
     FROM nda_signatures
     ORDER BY signed_at DESC`,
  )
  return result.rows
}

export async function getNdaPdf(id: number): Promise<{ documentId: string; pdf: Buffer } | null> {
  await ensureTable()
  const result = await pool.query<{ document_id: string; pdf: Buffer }>(
    `SELECT document_id, pdf FROM nda_signatures WHERE id = $1`,
    [id],
  )
  const row = result.rows[0]
  return row ? { documentId: row.document_id, pdf: row.pdf } : null
}
