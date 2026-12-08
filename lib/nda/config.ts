// Every business and legal setting for the NDA lives here.
// Change a value in this file and the page, the PDF, and the emails all follow.

export const NDA_CONFIG = {
  // Legal party name printed in the agreement and the signature block.
  truaxLegalName: "Truax Marketing LLC",
  // Brand name used in page copy and emails.
  truaxBrandName: "Truax Marketing Solutions",

  // Who signs for Truax. The signature image is lib/nda/assets/aaron-truax-signature.png.
  truaxSignerName: "Aaron Truax",
  truaxSignerTitle: "CEO",

  // Clause 8 terms. Governing law is Wyoming, where Truax Marketing LLC is
  // registered (the 2022 agreement said Colorado). Survival term is unchanged.
  governingLawState: "Wyoming",
  survivalYears: 3,

  // Dates on the agreement print in this timezone.
  timeZone: "America/New_York",

  // Email routing.
  ownerEmail: "aaron@truaxmarketing.com",
  fromAddress: "Truax Marketing <leads@truax.marketing>",

  // Public address of the signing page, printed on the signing record.
  pageUrl: "https://truaxmarketing.com/nda",

  // Max signings accepted from one IP address per hour.
  maxSigningsPerIpPerHour: 5,
} as const

// "December 8, 2026" in the configured timezone.
export function formatAgreementDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NDA_CONFIG.timeZone,
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date)
}

// "December 8, 2026 at 1:42 PM EST" in the configured timezone.
export function formatAgreementDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NDA_CONFIG.timeZone,
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date)
}
