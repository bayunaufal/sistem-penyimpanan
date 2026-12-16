import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bucket Storage - Portal Kampus",
  description:
    "Simulasi Bucket Storage berbasis cloud dengan akses publik untuk dokumen akademik institusi pendidikan.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={inter.className}>
      <body className="min-h-screen bg-[#f6f8f7] text-slate-800 antialiased">
        {children}
      </body>
    </html>
  );
}