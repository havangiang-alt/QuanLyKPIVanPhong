/** Phiên đăng nhập cho trang (server component). Dữ liệu nghiệp vụ vẫn lấy qua REST API có kiểm tra quyền. */
import { cookies } from "next/headers";
import { cache } from "react";
import { loadSession, sessionCookieName } from "./session";

export const currentUser = cache(async () => loadSession((await cookies()).get(sessionCookieName())?.value));
