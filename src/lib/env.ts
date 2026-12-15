/** Biến môi trường phía máy chủ. Đọc lười để `next build` không cần CSDL. */
export const env = {
  get databaseUrl() {
    const v = process.env.DATABASE_URL;
    if (!v) throw new Error("Thiếu biến môi trường DATABASE_URL");
    return v;
  },
  get isDemo() {
    return process.env.APP_MODE === "DEMO";
  },
  get appUrl() {
    return (process.env.APP_URL ?? "http://localhost:3100").replace(/\/$/, "");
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
