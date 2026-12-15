"use client";
import Link from "next/link";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import { PASSWORD_RULE } from "@/components/app/change-password";
import { Notice } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { call, errorText } from "@/lib/client";

const none = () => () => {};
/** Mã nằm sau dấu # nên không được gửi lên máy chủ hay ghi vào log truy cập. */
const tokenFromHash = () => new URLSearchParams(location.hash.slice(1)).get("token") ?? "";

export default function ActivatePage() {
  const token = useSyncExternalStore<string | null>(none, tokenFromHash, () => null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"form" | "busy" | "done">("form");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const p = String(f.get("p1"));
    if (p !== f.get("p2")) return setError("Hai lần nhập mật khẩu không giống nhau.");
    setState("busy");
    setError(null);
    try {
      await call("POST", "/auth/reset-password", { token, newPassword: p });
      setState("done");
    } catch (err) {
      setError(errorText(err));
      setState("form");
    }
  };
  return (
    <>
      <h1 className="mt-1 mb-6 text-2xl font-semibold">Đặt mật khẩu</h1>
      {state === "done" ? (
        <Notice tone="good" title="Đã đặt mật khẩu">
          <Link href="/login" className="underline">Đăng nhập</Link>
        </Notice>
      ) : token === "" ? (
        <Notice tone="bad" title="Liên kết không đầy đủ">Vui lòng mở lại đúng liên kết do quản trị hệ thống gửi.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="space-y-1.5">
            <Label htmlFor="p1">Mật khẩu mới</Label>
            <Input id="p1" name="p1" type="password" required autoComplete="new-password" className="h-11 bg-card" aria-describedby="rule" />
            <p id="rule" className="text-xs text-muted-foreground">{PASSWORD_RULE}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p2">Nhập lại mật khẩu mới</Label>
            <Input id="p2" name="p2" type="password" required autoComplete="new-password" className="h-11 bg-card" />
          </div>
          <Button type="submit" className="h-11 w-full" disabled={state === "busy" || token === null}>Lưu mật khẩu</Button>
        </form>
      )}
    </>
  );
}
