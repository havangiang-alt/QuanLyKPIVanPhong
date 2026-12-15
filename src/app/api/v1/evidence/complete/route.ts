import { z } from "zod";
import { api } from "@/server/api";
import { completeUpload } from "@/server/services/execution";

export const POST = api({ body: z.object({ id: z.guid() }) }, ({ ctx, body }) => completeUpload(ctx, body.id));
