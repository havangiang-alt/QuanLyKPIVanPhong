"use client";
import { Trash2 } from "lucide-react";
import { call } from "@/lib/client";
import { FormDialog } from "./form-dialog";

/** Kế hoạch nháp chưa có việc nào: xóa được, có ghi nhật ký thao tác. */
export function DeletePlan({ id, label, after }: { id: string; label: string; after?: () => void }) {
  return (
    <FormDialog
      label="Xóa"
      icon={<Trash2 />}
      size="sm"
      title="Xóa kế hoạch tuần nháp?"
      description={`${label}: kế hoạch chưa có việc nào, chưa giao cho ai. Thao tác được ghi vào nhật ký.`}
      submit="Xóa kế hoạch"
      danger
      done="Đã xóa kế hoạch"
      onSubmit={() => call("DELETE", `/work-plans/${id}`)}
      after={after}
    />
  );
}
