import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "User stories · Chap",
  description:
    "Explore the people, needs and outcomes behind Chap and its climate data tools.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
