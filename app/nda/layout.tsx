import { Metadata } from "next";

// This page is shared by direct link with clients and partners.
// It stays out of search results and out of the sitemap.
export const metadata: Metadata = {
  title: "Mutual NDA",
  description:
    "Sign the Truax Marketing Solutions mutual non-disclosure agreement online and get a fully signed PDF by email.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
  alternates: {
    canonical: "https://truaxmarketing.com/nda",
  },
};

export default function NdaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
