"use client";
/** Gọi REST API từ giao diện. Quyền luôn do máy chủ quyết định; giao diện chỉ hiển thị kết quả. */
import { toast } from "sonner";
import useSWR, { mutate as mutateAll, type SWRConfiguration } from "swr";

/** Kiểu sau khi đi qua JSON: Date thành chuỗi ISO */
export type Json<T> = T extends Date ? string : T extends (infer U)[] ? Json<U>[] : T extends object ? { [K in keyof T]: Json<T[K]> } : T;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Res<F extends (...a: any[]) => any> = Json<Awaited<ReturnType<F>>>;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: unknown[] = [],
    public requestId?: string,
  ) {
    super(message);
  }
}

const BASE = "/api/v1";

async function parseError(res: Response): Promise<ApiError> {
  const b = (await res.json().catch(() => null)) as { error?: { code: string; message: string; details?: unknown[]; requestId?: string } } | null;
  const e = b?.error;
  if (res.status === 401 && typeof window !== "undefined" && location.pathname !== "/login")
    location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  return new ApiError(res.status, e?.code ?? "NETWORK", e?.message ?? "Không kết nối được máy chủ. Vui lòng thử lại.", e?.details, e?.requestId);
}

export async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: "same-origin",
      headers: method === "GET" ? undefined : { ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }), "Idempotency-Key": crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}` },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
  }
  if (!res.ok) throw await parseError(res);
  return (await res.json().catch(() => null)) as T;
}

export const qs = (o: Record<string, string | number | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const useApi = <T>(path: string | null, cfg?: SWRConfiguration<T, ApiError>) =>
  useSWR<T, ApiError>(path, (p: string) => call<T>("GET", p), {
    keepPreviousData: true,
    shouldRetryOnError: (e) => (e as ApiError).status === 0 || (e as ApiError).status >= 500,
    errorRetryCount: 2,
    ...cfg,
  });

/** Nạp lại mọi dữ liệu đang hiển thị sau khi ghi, để các màn hình luôn khớp máy chủ. */
export const refreshAll = () => mutateAll(() => true);

export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message + (e.status >= 500 && e.requestId ? ` (mã ${e.requestId})` : "") : "Có lỗi xảy ra. Vui lòng thử lại.";

/** Chạy thao tác ghi: báo kết quả và nạp lại dữ liệu. Trả về null nếu lỗi. */
export async function act<T>(run: () => Promise<T>, ok?: string): Promise<{ data: T } | null> {
  try {
    const data = await run();
    if (ok) toast.success(ok);
    await refreshAll();
    return { data };
  } catch (e) {
    toast.error(errorText(e));
    return null;
  }
}

/** Tải tệp xuất; lỗi nghiệp vụ hiện thành thông báo thay vì trang trắng. */
export async function download(path: string) {
  try {
    const res = await fetch(BASE + path, { credentials: "same-origin" });
    if (!res.ok) throw await parseError(res);
    const cd = res.headers.get("content-disposition") ?? "";
    const name = /filename\*=UTF-8''([^;]+)/.exec(cd)?.[1] ?? /filename="?([^";]+)/.exec(cd)?.[1] ?? "tai-ve";
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: decodeURIComponent(name) });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) {
    toast.error(errorText(e));
  }
}
