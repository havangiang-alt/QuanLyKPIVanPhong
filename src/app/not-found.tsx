import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-6">
      <h1 className="text-xl font-semibold">Không tìm thấy trang</h1>
      <p className="text-muted-foreground">Đường dẫn không đúng hoặc nội dung đã được chuyển đi.</p>
      <Link href="/" className="text-primary underline">Về trang chính</Link>
    </main>
  );
}
