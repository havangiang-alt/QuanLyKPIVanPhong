import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DemoBanner } from "@/components/app/demo-banner";
import { ForcedPassword } from "@/components/app/forced-password";
import { MeProvider } from "@/components/app/session";
import { Shell } from "@/components/app/shell";
import { env } from "@/lib/env";
import { currentUser } from "@/server/page-session";
import { me } from "@/server/services/overview";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const [user, h] = [await currentUser(), await headers()];
  if (!user) redirect("/login");
  const info = await me({ user, requestId: h.get("x-request-id") ?? "page", ip: null, userAgent: null }, env.isDemo);
  return (
    <MeProvider me={info}>
      {env.isDemo && <DemoBanner />}
      {user.forcePasswordChange ? <ForcedPassword /> : <Shell>{children}</Shell>}
    </MeProvider>
  );
}
