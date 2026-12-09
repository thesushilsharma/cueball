import type { Metadata } from "next";
import "./globals.css";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Cueball — Precision Billiards Physics",
  description:
    "Deterministic 120 Hz billiards physics engine built with Next.js, PixiJS, and WebAssembly.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn("h-full antialiased font-sans")}>
      <body className="min-h-full bg-background text-foreground selection:bg-primary/15 selection:text-foreground">
        {children}
      </body>
    </html>
  );
}
