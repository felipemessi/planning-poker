import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Planning Poker", description: "Planning poker para times ágeis" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
