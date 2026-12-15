import { api } from "@/server/api";
import { previewMonth, zPreviewQuery } from "@/server/services/monthly";

export const GET = api({ query: zPreviewQuery }, ({ ctx, query }) => previewMonth(ctx, query.departmentId, query.month));
