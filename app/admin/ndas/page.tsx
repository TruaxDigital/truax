import { redirect } from "next/navigation"
import { isAdminAuthenticated } from "@/lib/admin-auth"
import { getNdas, type NdaRecord } from "@/lib/nda/db"
import { logout } from "@/app/admin/actions"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Download, FileSignature, Inbox, LogOut, MailX } from "lucide-react"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Signed NDAs | Truax Marketing",
  robots: { index: false, follow: false },
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

function EmailBadge({ status }: { status: string }) {
  if (status === "sent") {
    return <Badge className="bg-primary/15 text-primary hover:bg-primary/15">Delivered</Badge>
  }
  if (status === "failed") {
    return <Badge variant="destructive">Email failed</Badge>
  }
  return <Badge variant="secondary">Pending</Badge>
}

export default async function NdasPage() {
  if (!(await isAdminAuthenticated())) {
    redirect("/admin")
  }

  let ndas: NdaRecord[] = []
  let loadError = false
  try {
    ndas = await getNdas()
  } catch (error) {
    console.error("Admin NDAs: failed to load", error)
    loadError = true
  }

  const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000
  const stats = [
    { label: "Signed NDAs", value: ndas.length, icon: FileSignature },
    {
      label: "Signed in last 30 days",
      value: ndas.filter((n) => new Date(n.signed_at).getTime() > monthAgo).length,
      icon: Inbox,
    },
    {
      label: "Signer email failed",
      value: ndas.filter((n) => n.signer_email_status === "failed").length,
      icon: MailX,
    },
  ]

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Signed NDAs</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Every NDA signed at /nda, with the signed PDF saved the moment it is created.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <a href="/admin/leads">
                <Inbox className="mr-2 size-4" />
                Leads
              </a>
            </Button>
            <form action={logout}>
              <Button type="submit" variant="ghost">
                <LogOut className="mr-2 size-4" />
                Sign out
              </Button>
            </form>
          </div>
        </header>

        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {stats.map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Icon className="size-4" />
                <span className="text-sm">{label}</span>
              </div>
              <p className="mono-stat mt-2 text-3xl font-semibold text-foreground">{value}</p>
            </div>
          ))}
        </section>

        {loadError ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-sm text-foreground">
            Could not load signed NDAs from the database. Check the DATABASE_URL setting and the server logs.
          </div>
        ) : ndas.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
            No one has signed yet. Send a client to truaxmarketing.com/nda and the signed copy shows up here.
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Signed</TableHead>
                  <TableHead>Signer</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Document ID</TableHead>
                  <TableHead>Signer email</TableHead>
                  <TableHead className="text-right">PDF</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ndas.map((nda) => (
                  <TableRow key={nda.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(nda.signed_at)}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{nda.signer_name}</div>
                      <a href={`mailto:${nda.signer_email}`} className="text-sm text-primary hover:underline">
                        {nda.signer_email}
                      </a>
                    </TableCell>
                    <TableCell>
                      <div className="text-foreground">{nda.signer_company || "Individual"}</div>
                      {nda.signer_title && (
                        <div className="text-sm text-muted-foreground">{nda.signer_title}</div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{nda.document_id}</TableCell>
                    <TableCell>
                      <EmailBadge status={nda.signer_email_status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="sm">
                        <a href={`/admin/ndas/${nda.id}/pdf`} download>
                          <Download className="mr-2 size-4" />
                          Download
                        </a>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </main>
  )
}
