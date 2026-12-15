import { api } from "@/server/api";
import { listQuality } from "@/server/services/quality";

export const GET = api({}, ({ ctx }) => listQuality(ctx));
