import type { Metadata } from "next";
import "./globals.css";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { SiteHeader } from "@/components/site-header";
import { cn } from "@/lib/utils";

const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "Agent Fleet", template: "%s | Agent Fleet" },
  description:
    "Verify AI agents published as ENS subnames: one resolver per agent, a signed proof from every endpoint.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn("font-sans antialiased", sans.variable, mono.variable)}>
      <body className="min-h-dvh">
        <SiteHeader />
        <main className="mx-auto w-full max-w-[1120px] px-5 pt-10 pb-24 sm:px-8">{children}</main>
      </body>
    </html>
  );
}
