"use client";
import { ChangePassword } from "./change-password";

export const ForcedPassword = () => (
  <main className="mx-auto max-w-sm px-5 py-12">
    <h1 className="mb-1 text-2xl font-semibold">Đổi mật khẩu</h1>
    <p className="mb-6 text-muted-foreground">Anh/chị cần đổi mật khẩu trước khi bắt đầu sử dụng.</p>
    <ChangePassword onDone={() => location.assign("/")} />
  </main>
);
