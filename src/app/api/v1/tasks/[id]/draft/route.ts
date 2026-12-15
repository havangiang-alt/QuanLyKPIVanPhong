import { api } from "@/server/api";
import { deleteDraft } from "@/server/services/tasks";

/** Bỏ việc nháp chưa giao (chưa phát sinh điểm). */
export const DELETE = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, ({ ctx, params }) => deleteDraft(ctx, params.id!));
