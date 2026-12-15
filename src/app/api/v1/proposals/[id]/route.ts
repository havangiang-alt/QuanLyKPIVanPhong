import { api } from "@/server/api";
import { withdrawProposal } from "@/server/services/coordination";

/** Nhân viên rút đề xuất của mình khi chưa được xử lý. */
export const DELETE = api({}, ({ ctx, params }) => withdrawProposal(ctx, params.id!));
