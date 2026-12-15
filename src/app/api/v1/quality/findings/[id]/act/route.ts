import { api } from "@/server/api";
import { actOnFinding, zFindingAct } from "@/server/services/quality";

export const POST = api({ body: zFindingAct }, ({ ctx, params, body }) => actOnFinding(ctx, params.id!, body));
