import type { NextConfig } from "next";

const config: NextConfig = {
  // These packages load voice files or a PDF worker relative to their modules.
  serverExternalPackages: ["kokoro-js", "pdfjs-dist"],
};

export default config;
