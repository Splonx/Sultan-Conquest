import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sultan's Conquest Online",
  description: "A simple browser multiplayer desert arena game."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
