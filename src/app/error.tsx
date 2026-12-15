"use client";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col justify-center gap-3 p-6">
      <h1 className="text-xl font-semibold">Trang gặp lỗi</h1>
      <p className="text-muted-foreground">Dữ liệu đã lưu không bị ảnh hưởng. Vui lòng thử lại; nếu vẫn lỗi hãy báo quản trị{error.digest ? ` kèm mã ${error.digest}` : ""}.</p>
      <Button onClick={reset} className="w-fit">Thử lại</Button>
    </main>
  );
}
