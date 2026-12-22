import { api } from "@/server/api";
import { BROADCAST_ROLES, listAnnouncements, sendAnnouncement, zBroadcast } from "@/server/services/announcements";

/** Chỉ Quản trị hệ thống, Lãnh đạo công ty, Trưởng phòng Hành chính. Phụ trách bộ phận không được gửi. */
export const GET = api({ roles: BROADCAST_ROLES }, async () => ({ items: await listAnnouncements() }));
export const POST = api({ roles: BROADCAST_ROLES, body: zBroadcast }, ({ ctx, body }) => sendAnnouncement(ctx, body));
