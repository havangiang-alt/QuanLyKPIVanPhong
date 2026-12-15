import { api } from "@/server/api";
import { createAppeal, listAppeals, zAppealCreate, zAppealQuery } from "@/server/services/disputes";

export const GET = api({ query: zAppealQuery }, ({ ctx, query }) => listAppeals(ctx, query));
export const POST = api({ body: zAppealCreate, status: 201 }, ({ ctx, body }) => createAppeal(ctx, body));
