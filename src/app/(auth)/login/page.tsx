import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/page-session";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Đăng nhập" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // Chỉ chuyển tiếp trong ứng dụng, tránh open redirect
  const target = next && /^\/(?![/\\])/.test(next) ? next : "/";
  if (await currentUser()) redirect(target);
  return <LoginForm next={target} />;
}
