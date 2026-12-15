import { api } from "@/server/api";
import { trend, zTrend } from "@/server/services/overview";

export const GET = api({ query: zTrend }, ({ ctx, query }) => trend(ctx, query));
