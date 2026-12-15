import { api } from "@/server/api";
import { reportIncident, zIncident } from "@/server/services/vehicles";

export const POST = api({ body: zIncident, status: 201 }, ({ ctx, body }) => reportIncident(ctx, body));
