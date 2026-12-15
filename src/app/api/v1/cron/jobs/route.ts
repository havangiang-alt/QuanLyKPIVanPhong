import { timingSafeEqual } from "node:crypto";
import { api } from "@/server/api";
import { forbidden } from "@/lib/errors";
import { runJobs } from "@/server/services/jobs";

/** Vercel Cron gọi kèm "Authorization: Bearer <CRON_SECRET>". Không đặt CRON_SECRET thì đường này luôn từ chối. */
export const GET = api({ public: true }, async ({ req }) => {
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) throw forbidden();
  return runJobs();
});
export const maxDuration = 60;
