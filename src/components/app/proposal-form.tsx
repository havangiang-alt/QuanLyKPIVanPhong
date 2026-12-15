"use client";
import { Lightbulb } from "lucide-react";
import { addDays } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmtNum } from "@/lib/labels";
import type { listCatalog } from "@/server/services/catalog";
import { weekOptions, weekText } from "./filters";
import { FormDialog, str } from "./form-dialog";
import { useMe } from "./session";

/** Nhân viên đề xuất việc cho tuần; chỉ thành việc sau khi trưởng phòng duyệt. Điểm do máy chủ tính từ danh mục. */
export function ProposalForm({ week }: { week: string }) {
  const me = useMe();
  const month = addDays(week, 4).slice(0, 7);
  const { data } = useApi<Res<typeof listCatalog>>(me.employeeDepartmentCode ? `/catalog${qs({ departmentCode: me.employeeDepartmentCode, month })}` : null);
  const jobs = (data?.items ?? []).filter((j) => j.officialEnabled && j.departmentId === me.employeeDepartmentId);
  const weeks = weekOptions(0, 4);
  if (!weeks.some((w) => w.value === week)) weeks.push({ value: week, label: weekText(week) });
  return (
    <FormDialog
      label="Đề xuất công việc"
      icon={<Lightbulb />}
      variant="default"
      size="default"
      wide
      title="Đề xuất công việc"
      description={jobs.length ? "Trưởng phòng duyệt trước khi việc được giao và tính điểm." : "Nhóm của anh/chị chưa có mã công việc được lãnh đạo duyệt, nên chưa đề xuất được."}
      fields={[
        { name: "week", label: "Tuần", type: "select", required: true, value: week, options: weeks },
        { name: "due", label: "Hạn hoàn thành", type: "date", required: true, value: addDays(week, 4) },
        { name: "job", label: "Mã công việc", type: "select", required: true, wide: true, options: jobs.map((j) => ({ value: j.code, label: `${j.code} – ${j.name}` })) },
        { name: "title", label: "Tên việc cụ thể", required: true, wide: true },
        { name: "output", label: "Sản phẩm sẽ bàn giao", type: "textarea", required: true },
        { name: "scale", label: "Hệ số quy mô đề nghị", type: "select", required: true, value: "1", options: ["1", "1.5", "2"].map((x) => ({ value: x, label: fmtNum(x) })), hint: "Khác 1 chỉ dùng được khi mã đã có ngưỡng được duyệt." },
        { name: "scope", label: "Phạm vi (để phân biệt với việc khác)" },
        { name: "why", label: "Căn cứ khối lượng", type: "textarea", required: true, when: (v) => str(v.scale) !== "1" },
        { name: "note", label: "Ghi chú", type: "textarea", rows: 2 },
      ]}
      submit="Gửi đề xuất"
      done="Đã gửi trưởng phòng"
      onSubmit={(v) => call("POST", "/proposals", { weekStart: str(v.week), dueDate: str(v.due), jobCode: str(v.job), title: str(v.title), expectedOutput: str(v.output), scaleFactor: str(v.scale), scaleReason: str(v.why), scopeKey: str(v.scope), note: str(v.note) })}
    >
      {(v) => {
        const j = jobs.find((x) => x.code === str(v.job));
        if (!j) return null;
        return <p className="rounded-md bg-muted px-3 py-2">Điểm cơ bản {fmtNum(j.basePoints)} (độ khó {j.complexity}). Tiêu chí: {j.acceptanceCriteria}</p>;
      }}
    </FormDialog>
  );
}
