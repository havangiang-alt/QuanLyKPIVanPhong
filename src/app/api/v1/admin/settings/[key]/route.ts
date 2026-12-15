import { api } from "@/server/api";
import { proposeSetting, zSettingPut } from "@/server/services/period";

export const PUT = api({ roles: ["SYSTEM_ADMIN", "COMPANY_LEADER", "OFFICE_HEAD"], body: zSettingPut }, ({ ctx, params, body }) => proposeSetting(ctx, params.key!, body.value));
