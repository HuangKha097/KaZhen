import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { cookies } from "next/headers";
import { Poppins, Noto_Sans, Noto_Sans_SC } from "next/font/google";
import { AppProviders } from "./ui-provider";

const poppins = Poppins({ weight: ["400", "500", "600", "700"], subsets: ["latin", "latin-ext"], variable: "--font-poppins", display: "swap" });
const fallback = Noto_Sans({ subsets: ["latin", "latin-ext", "vietnamese"], variable: "--font-fallback", display: "swap" });
const hanzi = Noto_Sans_SC({ subsets: ["latin"], variable: "--font-hanzi", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "Kazhen",
  description: "Học và luyện tập tiếng Trung.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = (await cookies()).get("kazhen-locale")?.value === "en" ? "en" : "vi";
  return (
    <html lang={locale} className={`${poppins.variable} ${fallback.variable} ${hanzi.variable}`}>
      <body><AppProviders initialLocale={locale}>{children}</AppProviders></body>
    </html>
  );
}
