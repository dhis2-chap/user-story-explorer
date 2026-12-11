import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { colors, spacers } from "@dhis2/ui-constants";
import "@fontsource-variable/inter";
import "./globals.css";

// Same variable names exposed by DHIS2 CssVariables in Chap Blocks.
const designTokens = Object.fromEntries([
  ...Object.entries(colors).map(([key, value]) => [`--colors-${key}`, value]),
  ...Object.entries(spacers).map(([key, value]) => [`--spacers-${key}`, value]),
]) as CSSProperties;

export const metadata: Metadata = {
  title: "User stories · Chap",
  description:
    "Explore the people, needs and outcomes behind Chap and its climate data tools.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" style={designTokens}>
      <body>{children}</body>
    </html>
  );
}
