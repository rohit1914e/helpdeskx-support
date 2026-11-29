import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, JetBrains_Mono, Young_Serif } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"], display: "swap" });
const youngSerif = Young_Serif({ variable: "--font-young-serif", subsets: ["latin"], weight: "400", display: "swap" });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "500"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3120"),
  title: { default: "HelpdeskX: customer support with SLAs you can see", template: "%s | HelpdeskX" },
  description:
    "HelpdeskX is a customer support desk for small teams: a customer portal, shared ticket queues, SLA timers, internal notes, attachments, search and live updates.",
  openGraph: { type: "website", siteName: "HelpdeskX" },
};

export const viewport: Viewport = { themeColor: "#0e1120", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${hanken.variable} ${youngSerif.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {children}
        <Toaster position="bottom-right" theme="dark" richColors closeButton />
      </body>
    </html>
  );
}
