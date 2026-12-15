import { api } from "@/server/api";
import { history, zHistory } from "@/server/services/overview";

export const GET = api({ query: zHistory }, ({ ctx, query }) => history(ctx, query));
