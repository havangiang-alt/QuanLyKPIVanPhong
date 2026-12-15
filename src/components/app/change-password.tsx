"use client";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { call, errorText } from "@/lib/client";
import { Notice } from "./page";

export const PASSWORD_RULE = "Tối thiểu 10 ký tự, có cả chữ và số, không chứa tên đăng nhập.";

export function ChangePassword({ onDone }: { onDone?: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (f.get("p1") !== f.get("p2")) return setError("Hai lần nhập mật khẩu mới không giống nhau.");
    setBusy(true);
    setError(null);
    try {
      await call("POST", "/auth/change-password", { currentPassword: f.get("current"), newPassword: f.get("p1") });
      form.reset();
      toast.success("Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.");
      onDone?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="max-w-sm space-y-4">
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="space-y-1.5">
        <Label htmlFor="current">Mật khẩu hiện tại</Label>
        <Input id="current" name="current" type="password" required autoComplete="current-password" className="bg-card" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p1">Mật khẩu mới</Label>
        <Input id="p1" name="p1" type="password" required autoComplete="new-password" className="bg-card" aria-describedby="pw-rule" />
        <p id="pw-rule" className="text-xs text-muted-foreground">{PASSWORD_RULE}</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p2">Nhập lại mật khẩu mới</Label>
        <Input id="p2" name="p2" type="password" required autoComplete="new-password" className="bg-card" />
      </div>
      <Button type="submit" disabled={busy}>Đổi mật khẩu</Button>
    </form>
  );
}
