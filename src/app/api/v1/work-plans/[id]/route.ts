import { z } from "zod";
import { api, zOptText } from "@/server/api";
import { getPlan, updatePlanNote } from "@/server/services/tasks";

export const GET = api({}, ({ ctx, params }) => getPlan(ctx, params.id!));
export const PATCH = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: z.object({ note: zOptText(1000) }) }, ({ ctx, params, body }) => updatePlanNote(ctx, params.id!, body.note));
