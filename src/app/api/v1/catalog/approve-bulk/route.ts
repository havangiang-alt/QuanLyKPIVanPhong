import { api } from "@/server/api";
import { approveJobs, zJobApproveBulk } from "@/server/services/catalog";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zJobApproveBulk }, ({ ctx, body }) => approveJobs(ctx, body.codes, body.effectiveMonth, body.reason));
