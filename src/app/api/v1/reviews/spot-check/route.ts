import { api } from "@/server/api";
import { spotCheckList, zSpotCheckQuery } from "@/server/services/execution";

/** GET /reviews/spot-check: việc tự hoàn thành cuối ngày, chờ trưởng phòng kiểm tra ngẫu nhiên */
export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zSpotCheckQuery }, ({ ctx, query }) => spotCheckList(ctx, query));
