import { api } from "@/server/api";
import { reviewAssignment, zReview } from "@/server/services/execution";

/** POST /reviews/{assignmentId} */
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zReview }, ({ ctx, params, body }) => reviewAssignment(ctx, params.id!, body));
