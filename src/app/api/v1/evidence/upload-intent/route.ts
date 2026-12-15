import { api } from "@/server/api";
import { uploadIntent, zUploadIntent } from "@/server/services/execution";

export const POST = api({ body: zUploadIntent, status: 201 }, ({ ctx, body }) => uploadIntent(ctx, body));
