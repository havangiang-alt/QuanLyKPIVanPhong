import { api } from "@/server/api";
import { spotCheckAssignment, zSpotCheck } from "@/server/services/execution";

/** POST /reviews/{assignmentId}/spot-check: kết quả kiểm tra thực tế */
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zSpotCheck }, ({ ctx, params, body }) => spotCheckAssignment(ctx, params.id!, body));
