import { api } from "@/server/api";
import { dashboard, zSummary } from "@/server/services/overview";

export const GET = api({ query: zSummary }, ({ ctx, query }) => dashboard(ctx, query));
