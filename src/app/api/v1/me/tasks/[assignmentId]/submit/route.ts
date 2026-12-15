import { api } from "@/server/api";
import { submitAssignment, zSubmit } from "@/server/services/execution";

export const POST = api({ body: zSubmit }, ({ ctx, params, body }) => submitAssignment(ctx, params.assignmentId!, body));
