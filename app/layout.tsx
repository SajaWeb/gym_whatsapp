import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
export const metadata: Metadata = { title: "Recepción del gimnasio", robots: { index: false } };
export default function Root({ children }: { children: ReactNode }) {
  return <html lang="es"><body>{children}</body></html>;
}
