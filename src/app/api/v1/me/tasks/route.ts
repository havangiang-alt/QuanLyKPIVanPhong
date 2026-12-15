import { api } from "@/server/api";
import { listMyTasks, zTaskQuery } from "@/server/services/tasks";

export const GET = api({ query: zTaskQuery }, ({ ctx, query }) => listMyTasks(ctx, query));
