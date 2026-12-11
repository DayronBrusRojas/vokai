import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Newsreader,
  Plus_Jakarta_Sans,
} from "next/font/google";
import type { CSSProperties, ReactNode } from "react";
import "./styles.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Vokai · Estudio contextual de vocabulario",
  description: "Convierte lo que lees en lo que aprendes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="es"
      className={`${jakarta.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
      style={{ "--font-sans": jakarta.style.fontFamily } as CSSProperties}
    >
      <body>{children}</body>
    </html>
  );
}
