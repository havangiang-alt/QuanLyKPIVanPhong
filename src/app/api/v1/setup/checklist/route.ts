import { api } from "@/server/api";
import { checklist } from "@/server/services/overview";

export const GET = api({ roles: ["SYSTEM_ADMIN", "COMPANY_LEADER", "OFFICE_HEAD"] }, checklist);
