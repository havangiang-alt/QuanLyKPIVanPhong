import { api } from "@/server/api";
import { acknowledgeReport } from "@/server/services/accounting";

export const POST = api({ roles: ["ACCOUNTANT"] }, ({ ctx, params }) => acknowledgeReport(ctx, params.id!));
