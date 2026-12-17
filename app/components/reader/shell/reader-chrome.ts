import { type ReaderFontFamily } from "../../../../src/domain/reader-settings";

export const READER_FONTS: {
  id: ReaderFontFamily;
  label: string;
  css: string;
}[] = [
  { id: "serif", label: "Editorial", css: "var(--font-serif), Georgia, serif" },
  {
    id: "literaria",
    label: "Literaria",
    css: "var(--font-literary), Georgia, serif",
  },
  {
    id: "sans",
    label: "Moderna",
    css: "var(--font-sans), system-ui, sans-serif",
  },
  {
    id: "legible",
    label: "Legible",
    css: "var(--font-legible), system-ui, sans-serif",
  },
  { id: "mono", label: "Mono", css: "var(--font-mono), monospace" },
];

export const ICON = { size: 22, strokeWidth: 1.8 } as const;
