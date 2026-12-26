import { SITE_URL } from "@/lib/site";
import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Shantell_Sans } from "next/font/google";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";
import "@/styles/listener.css";

// Atkinson Hyperlegible was drawn by the Braille Institute so similar letters stay apart (Il1, O0): useful next to maths.
const sans = Atkinson_Hyperlegible_Next({ variable: "--font-ui", subsets: ["latin"] });
// The listener's handwriting. Its "informal" axis follows the listener's age.
const hand = Shantell_Sans({ variable: "--font-shantell", subsets: ["latin"], axes: ["INFM", "BNCE"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Pedagogue", template: "%s | Pedagogue" },
  description: "Explain what you're studying to a curious listener who asks about the part you skipped.",
  applicationName: "Pedagogue",
  openGraph: { siteName: "Pedagogue", type: "website", locale: "en_US" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f9ee" },
    { media: "(prefers-color-scheme: dark)", color: "#14191f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${hand.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
