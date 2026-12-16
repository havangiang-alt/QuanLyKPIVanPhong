"use client";
import { Lightbulb } from "lucide-react";
import { addDays, fromVn, vnDate, weekStartOf } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { parseTime } from "@/lib/date-input";
import { fmtNum } from "@/lib/labels";
import type { listCatalog } from "@/server/services/catalog";
import type { Value } from "./fields";
import { FormDialog, str } from "./form-dialog";
import { useMe } from "./session";

/** Nhân viên đề xuất việc cho tuần; chỉ thành việc sau khi trưởng phòng duyệt. Điểm do máy chủ tính từ danh mục. */
export function ProposalForm({ week }: { week: string }) {
  const me = useMe();
  const month = addDays(week, 4).slice(0, 7);
  const { data } = useApi<Res<typeof listCatalog>>(me.employeeDepartmentCode ? `/catalog${qs({ departmentCode: me.employeeDepartmentCode, month })}` : null);
  const jobs = (data?.items ?? []).filter((j) => j.officialEnabled && j.departmentId === me.employeeDepartmentId);
  const oldest = addDays(vnDate(), -30);
  // Ghi như nhật ký: mặc định hôm nay nếu hôm nay thuộc tuần đang xem
  const today = vnDate();
  const day = today >= week && today <= addDays(week, 6) ? today : week < oldest ? oldest : week;
  const hm = (t: string, fallback: string) => parseTime(t) ?? fallback;
  const pastDue = (v: Record<string, Value>) => !!str(v.due) && fromVn(str(v.due), hm(str(v.dueTime), "17:30")) < new Date();
  return (
    <FormDialog
      label="Đề xuất công việc"
      icon={<Lightbulb />}
      variant="default"
      size="default"
      wide
      title="Đề xuất công việc"
      description={jobs.length ? "Ghi việc phát sinh ngoài việc đã giao đầu tuần, như nhật ký công việc. Được làm nhiều việc trong ngày, kể cả trùng giờ. Trưởng phòng duyệt thì việc mới được tính điểm." : "Nhóm của anh/chị chưa có mã công việc được lãnh đạo duyệt, nên chưa đề xuất được."}
      fields={[
        { name: "start", label: "Ngày bắt đầu", type: "date", required: true, value: day, hint: "Việc đã làm mà chưa kịp tạo: chọn ngày đã làm, lùi tối đa 30 ngày." },
        { name: "startTime", label: "Giờ bắt đầu", type: "time", required: true, value: "08:00", hint: "Gõ 8, 8h, 8:30 hoặc 8h30." },
        { name: "due", label: "Ngày kết thúc (hạn)", type: "date", required: true, value: day },
        { name: "dueTime", label: "Giờ kết thúc", type: "time", required: true, value: "17:30" },
        { name: "backfill", label: "Lý do ghi nhận bổ sung", required: true, wide: true, when: pastDue, hint: "Hạn đã qua: ghi rõ việc đã làm khi nào, vì sao chưa tạo kịp." },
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
      onSubmit={(v) => call("POST", "/proposals", { weekStart: weekStartOf(str(v.start)), startDate: str(v.start), dueDate: str(v.due), startTime: hm(str(v.startTime), str(v.startTime)), dueTime: hm(str(v.dueTime), str(v.dueTime)), backfillReason: pastDue(v) ? str(v.backfill) : null, jobCode: str(v.job), title: str(v.title), expectedOutput: str(v.output), scaleFactor: str(v.scale), scaleReason: str(v.why), scopeKey: str(v.scope), note: str(v.note) })}
    >
      {(v) => {
        const j = jobs.find((x) => x.code === str(v.job));
        if (!j) return null;
        return <p className="rounded-md bg-muted px-3 py-2">Điểm cơ bản {fmtNum(j.basePoints)} (độ khó {j.complexity}). Tiêu chí: {j.acceptanceCriteria}</p>;
      }}
    </FormDialog>
  );
}
