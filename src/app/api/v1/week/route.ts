import { api } from "@/server/api";
import { weekBoard, zBoard } from "@/server/services/coordination";

export const GET = api({ query: zBoard }, ({ ctx, query }) => weekBoard(ctx, query));
