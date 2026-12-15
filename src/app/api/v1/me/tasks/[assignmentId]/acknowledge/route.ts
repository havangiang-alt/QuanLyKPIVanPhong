import { api } from "@/server/api";
import { acknowledge } from "@/server/services/execution";

export const POST = api({}, ({ ctx, params }) => acknowledge(ctx, params.assignmentId!));
