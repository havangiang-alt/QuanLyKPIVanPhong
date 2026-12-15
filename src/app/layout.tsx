import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: { default: "ỨNG DỤNG QUẢN LÝ KPI - KHỐI VĂN PHÒNG", template: "%s · ỨNG DỤNG QUẢN LÝ KPI - KHỐI VĂN PHÒNG" },
  description: "Giao việc, nghiệm thu và chấm KPI tháng cho khối văn phòng",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content", themeColor: "#0a3a52" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        {children}
        <Toaster position="top-center" richColors closeButton duration={5000} />
      </body>
    </html>
  );
}
