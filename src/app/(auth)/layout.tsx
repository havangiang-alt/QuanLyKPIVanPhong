import type { ReactNode } from "react";
import { DemoBanner } from "@/components/app/demo-banner";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      {env.isDemo && <DemoBanner />}
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-10">
        <p className="text-sm font-medium text-primary">ỨNG DỤNG QUẢN LÝ KPI - KHỐI VĂN PHÒNG</p>
        {children}
      </main>
    </div>
  );
}
