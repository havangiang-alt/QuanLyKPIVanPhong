import { z } from "zod";
import { api, zText } from "@/server/api";
import { reviewAssignment } from "@/server/services/execution";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: z.object({ reason: zText(5, 4000) }) }, ({ ctx, params, body }) =>
  reviewAssignment(ctx, params.id!, { outcome: "RETURN_FOR_REVISION", comment: body.reason }),
);
