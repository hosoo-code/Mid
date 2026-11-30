import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "ID Pay — Төлбөрийн систем", description: "ID оруулж төлбөрөө аюулгүй төлнө." };
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="mn"><body>{children}</body></html>;
}
