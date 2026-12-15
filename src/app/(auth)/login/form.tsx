"use client";
import { Eye, EyeOff } from "lucide-react";
import { type FormEvent, useState } from "react";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Notice } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { call, errorText } from "@/lib/client";

export function LoginForm({ next }: { next: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await call("POST", "/auth/login", { login: f.get("login"), password: f.get("password") });
      location.assign(next);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <>
      <h1 className="mt-1 mb-6 text-2xl font-semibold">Đăng nhập</h1>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="space-y-1.5">
          <Label htmlFor="login">Tên đăng nhập hoặc email</Label>
          <Input id="login" name="login" required autoComplete="username" autoCapitalize="none" autoFocus className="h-11 bg-card" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Mật khẩu</Label>
          <div className="relative">
            <Input id="password" name="password" type={show ? "text" : "password"} required autoComplete="current-password" className="h-11 bg-card pr-11" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <Button type="submit" className="h-11 w-full" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</Button>
      </form>
      <div className="mt-4">
        <FormDialog
          label="Quên mật khẩu?"
          variant="link"
          className="h-auto px-0"
          title="Yêu cầu đặt lại mật khẩu"
          description="Quản trị hệ thống sẽ nhận yêu cầu và gửi cho anh/chị liên kết đặt lại mật khẩu dùng một lần."
          submit="Gửi yêu cầu"
          done="Nếu tài khoản tồn tại, quản trị hệ thống đã nhận được yêu cầu."
          fields={[{ name: "login", label: "Tên đăng nhập hoặc email", required: true }]}
          onSubmit={(v) => call("POST", "/auth/request-reset", { login: str(v.login) })}
        />
      </div>
    </>
  );
}
