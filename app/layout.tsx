import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
export const metadata: Metadata = {
  title: "Disponibilidad de tiendas · Rappi",
  description: "Historial de tiendas visibles, caídas anómalas y un asistente para preguntarle a los datos.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es" className={geist.variable}><body className="font-sans antialiased">{children}</body></html>;
}
