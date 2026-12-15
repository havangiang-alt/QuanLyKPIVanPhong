import { api } from "@/server/api";
import { storeUpload } from "@/server/services/execution";

export const PUT = api({}, ({ req, ctx, params }) => storeUpload(ctx, params.id!, req.body));
