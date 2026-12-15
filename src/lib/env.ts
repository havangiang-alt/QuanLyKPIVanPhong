/** Biến môi trường phía máy chủ. Đọc lười để `next build` không cần CSDL. */
export const env = {
  get databaseUrl() {
    // Tích hợp Neon/Vercel Postgres đặt sẵn DATABASE_URL hoặc POSTGRES_URL
    const v = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
    if (!v) throw new Error("Thiếu biến môi trường DATABASE_URL");
    return v;
  },
  get isDemo() {
    return process.env.APP_MODE === "DEMO";
  },
  get appUrl() {
    const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    return (process.env.APP_URL ?? (vercel ? `https://${vercel}` : "http://localhost:3100")).replace(/\/$/, "");
  },
  /** Vercel không có ổ đĩa lâu dài nên mặc định lưu tệp trong CSDL */
  get fileStorage(): "disk" | "db" {
    return process.env.FILE_STORAGE === "db" || (process.env.VERCEL && process.env.FILE_STORAGE !== "disk") ? "db" : "disk";
  },
  get poolMax() {
    const n = Number(process.env.DB_POOL_MAX);
    return n > 0 ? n : process.env.VERCEL ? 3 : 15;
  },
  get secureCookie() {
    return this.appUrl.startsWith("https://");
  },
  get uploadDir() {
    return process.env.UPLOAD_DIR ?? "./storage/official";
  },
  get sessionHours() {
    const n = Number(process.env.SESSION_HOURS);
    return n > 0 ? n : 12;
  },
};
