import { api } from "@/server/api";
import { getJob, reviseJob, setJobArchived, zJobPatch, zReason } from "@/server/services/catalog";

export const GET = api({}, ({ ctx, params }) => getJob(ctx, params.code!));
export const PATCH = api({ roles: ["SYSTEM_ADMIN", "OFFICE_HEAD"], body: zJobPatch }, ({ ctx, params, body }) => reviseJob(ctx, params.code!, body));
/** Ngừng sử dụng (lưu trữ), không xóa. */
export const DELETE = api({ roles: ["COMPANY_LEADER"], body: zReason }, ({ ctx, params, body }) => setJobArchived(ctx, params.code!, true, body.reason));
