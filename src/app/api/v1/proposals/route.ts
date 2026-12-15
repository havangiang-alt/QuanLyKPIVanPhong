import { api } from "@/server/api";
import { createProposal, listProposals, zProposal, zProposalQuery } from "@/server/services/coordination";

export const GET = api({ query: zProposalQuery }, ({ ctx, query }) => listProposals(ctx, query));
export const POST = api({ body: zProposal, status: 201 }, ({ ctx, body }) => createProposal(ctx, body));
