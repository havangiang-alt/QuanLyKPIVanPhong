import { z } from "zod";
import { api, zText } from "@/server/api";
import { escalateAppeal } from "@/server/services/disputes";

export const POST = api({ body: z.object({ reason: zText(5, 2000) }) }, ({ ctx, params, body }) => escalateAppeal(ctx, params.id!, body.reason));
