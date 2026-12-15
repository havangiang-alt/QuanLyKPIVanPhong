import { api } from "@/server/api";
import { decideProposal, zProposalDecide } from "@/server/services/coordination";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zProposalDecide }, ({ ctx, params, body }) => decideProposal(ctx, params.id!, body));
