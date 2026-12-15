import { env } from "@/lib/env";
import { api } from "@/server/api";
import { me } from "@/server/services/overview";

export const GET = api({ allowForced: true }, async ({ ctx }) => me(ctx, env.isDemo));
