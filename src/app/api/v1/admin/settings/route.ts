import { api } from "@/server/api";
import { listSettings } from "@/server/services/period";

export const GET = api({ roles: ["SYSTEM_ADMIN", "COMPANY_LEADER", "OFFICE_HEAD"] }, async () => ({ items: await listSettings() }));
