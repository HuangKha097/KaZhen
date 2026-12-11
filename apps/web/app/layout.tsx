import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { cookies } from "next/headers";
import { Noto_Sans_SC } from "next/font/google";
import localFont from "next/font/local";
import { AppProviders } from "./ui-provider";
import { ApplicationShell } from "./app-shell";
import { PdfJobProvider } from "./_pdf-review/pdf-job-provider";

const nunito = localFont({ src: "./fonts/nunito-sans-variable.ttf", weight: "200 1000", variable: "--font-nunito", display: "swap" });
const hanzi = Noto_Sans_SC({ subsets: ["latin"], variable: "--font-hanzi", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "Kazhen",
  description: "Học và luyện tập tiếng Trung.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = (await cookies()).get("kazhen-locale")?.value === "en" ? "en" : "vi";
  return (
    <html lang={locale} className={`${nunito.variable} ${hanzi.variable}`}>
      <body><AppProviders initialLocale={locale}><PdfJobProvider><ApplicationShell>{children}</ApplicationShell></PdfJobProvider></AppProviders></body>
    </html>
  );
}
