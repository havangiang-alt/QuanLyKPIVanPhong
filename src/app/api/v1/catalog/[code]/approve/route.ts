import { api } from "@/server/api";
import { approveJobs, zJobApprove } from "@/server/services/catalog";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zJobApprove }, ({ ctx, params, body }) => approveJobs(ctx, [params.code!], body.effectiveMonth, body.reason));
