import { api } from "@/server/api";
import { updateMyProgress, zProgress } from "@/server/services/execution";

export const POST = api({ body: zProgress }, ({ ctx, params, body }) => updateMyProgress(ctx, params.assignmentId!, body));
