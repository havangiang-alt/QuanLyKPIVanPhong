import { api } from "@/server/api";
import { cancelTask, getTaskDetail, zCancel } from "@/server/services/execution";
import { updateDraft, zTask } from "@/server/services/tasks";

export const GET = api({}, ({ ctx, params }) => getTaskDetail(ctx, params.id!));
/** Chỉ sửa được việc còn ở dạng nháp. */
export const PATCH = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zTask }, ({ ctx, params, body }) => updateDraft(ctx, params.id!, body));
/** Hủy mềm việc đã giao, có lý do. */
export const DELETE = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zCancel }, ({ ctx, params, body }) => cancelTask(ctx, params.id!, body));
