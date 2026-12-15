import { api } from "@/server/api";
import { readEvidence } from "@/server/services/execution";

export const GET = api({}, async ({ ctx, params }) => {
  const f = await readEvidence(ctx, params.id!);
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mediaType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, no-store",
    },
  });
});
