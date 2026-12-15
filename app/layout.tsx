import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AgentationProvider } from "@/components/AgentationProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AlphaMead ITAMS — Enterprise IT Asset Management",
  description:
    "Alpha Mead Group enterprise IT asset management system: lifecycle, custody, compliance, and TCO across 12+ African markets.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh bg-background font-[family-name:var(--font-body)] text-foreground antialiased">
        {children}
        <AgentationProvider />
      </body>
    </html>
  );
}
