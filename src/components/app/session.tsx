"use client";
import { createContext, type ReactNode, useContext } from "react";
import type { Json } from "@/lib/client";
import type { me } from "@/server/services/overview";
import type { Field } from "./fields";

export type Me = Json<Awaited<ReturnType<typeof me>>>;
const C = createContext<Me | null>(null);
export const MeProvider = ({ me, children }: { me: Me; children: ReactNode }) => <C.Provider value={me}>{children}</C.Provider>;
export function useMe() {
  const m = useContext(C);
  if (!m) throw new Error("Thiếu MeProvider");
  return m;
}

/** Lý do kèm quyết định phê duyệt của lãnh đạo; tùy chọn trừ khi quy định bắt buộc. */
export function useReasonField(opt: { required?: boolean; label?: string; hint?: string } = {}): Field {
  return {
    name: "reason",
    label: opt.label ?? "Lý do / ghi chú",
    type: "textarea",
    required: opt.required,
    hint: opt.hint,
  };
}
