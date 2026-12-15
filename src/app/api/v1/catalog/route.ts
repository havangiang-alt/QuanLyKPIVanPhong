import { api } from "@/server/api";
import { createJob, listCatalog, zCatalogQuery, zJobCreate } from "@/server/services/catalog";

export const GET = api({ query: zCatalogQuery }, ({ ctx, query }) => listCatalog(ctx, query));
export const POST = api({ roles: ["SYSTEM_ADMIN", "OFFICE_HEAD"], body: zJobCreate, status: 201 }, ({ ctx, body }) => createJob(ctx, body));
