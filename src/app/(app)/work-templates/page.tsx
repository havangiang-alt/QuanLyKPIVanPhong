"use client";
import { Archive, Plus, Repeat2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { reportCreated } from "@/components/app/created";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, Pick, thisWeek, useDepartments, useFilters, weekOptions } from "@/components/app/filters";
import { FormDialog, list, str } from "@/components/app/form-dialog";
import { Load, PageHeader, Section } from "@/components/app/page";
import { addDays } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmtNum } from "@/lib/labels";
import type { listCatalog } from "@/server/services/catalog";
import type { listEmployees } from "@/server/services/org";
import type { generateFromTemplates, listTemplates } from "@/server/services/tasks";

const WEEKDAYS = ["", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const days = WEEKDAYS.slice(1).map((label, i) => ({ value: String(i + 1), label }));

export default function Templates() {
  const router = useRouter();
  const { scoped } = useDepartments();
  const [f, set] = useFilters({ dept: "" });
  const dept = scoped.find((d) => d.id === f.dept) ?? (scoped.length === 1 ? scoped[0] : undefined);
  const [code, setCode] = useState("");
  const res = useApi<{ items: Res<typeof listTemplates> }>(`/work-templates${qs({ departmentId: f.dept })}`);
  const jobs = useApi<Res<typeof listCatalog>>(dept ? `/catalog${qs({ departmentCode: dept.code, status: "APPROVED" })}` : null);
  const staff = useApi<Res<typeof listEmployees>>(dept ? `/employees${qs({ departmentId: dept.id, status: "ACTIVE" })}` : null);
  const usable = (jobs.data?.items ?? []).filter((j) => j.officialEnabled && j.departmentId === dept?.id);
  const job = usable.find((j) => j.code === code);
  return (
    <>
      <PageHeader title="Việc định kỳ" description="Mẫu việc lặp lại hằng tuần. Khi dùng, hệ thống tạo việc nháp trong kế hoạch tuần để phụ trách kiểm tra rồi mới công bố.">
        {dept && (
          <FormDialog
            label="Tạo việc cho một tuần"
            icon={<Repeat2 />}
            size="default"
            title={`Tạo việc định kỳ – ${dept.name}`}
            description="Chạy lại cho cùng một tuần sẽ không tạo trùng."
            fields={[{ name: "week", label: "Tuần", type: "select", required: true, value: addDays(thisWeek(), 7), options: weekOptions(0, 6) }]}
            submit="Tạo việc nháp"
            done={null}
            onSubmit={(v) => call("POST", "/work-templates/generate", { departmentId: dept.id, weekStart: str(v.week) })}
            after={(r) => {
              const g = r as Res<typeof generateFromTemplates>;
              reportCreated(g);
              router.push(`/work-plans/${g.id}`);
            }}
          />
        )}
      </PageHeader>
      <FilterBar>
        <DeptPick value={f.dept} onChange={(d) => { set({ dept: d }); setCode(""); }} all="Tất cả" />
        {dept && <Pick label="Thêm mẫu cho mã công việc" value={code} onChange={setCode} all="— Chọn mã —" options={usable.map((j) => ({ value: j.code, label: `${j.code} – ${j.name}` }))} />}
        {dept && job && (
          <FormDialog
            key={job.code}
            label="Thêm mẫu"
            icon={<Plus />}
            variant="default"
            size="default"
            wide
            title={`Mẫu định kỳ: ${job.code}`}
            fields={[
              { name: "title", label: "Tên việc", required: true, value: job.name, wide: true },
              { name: "output", label: "Kết quả cần bàn giao", type: "textarea", required: true, value: job.componentDescription },
              { name: "checklist", label: "Tiêu chí nghiệm thu (mỗi dòng một tiêu chí)", type: "textarea", value: job.acceptanceCriteria ?? "" },
              { name: "scope", label: "Ca / khu vực / phạm vi" },
              { name: "start", label: "Bắt đầu", type: "select", required: true, value: "1", options: days },
              { name: "due", label: "Đến hạn", type: "select", required: true, value: "5", options: days },
              { name: "evidence", label: "Bắt buộc có tệp minh chứng", type: "checkbox", wide: true },
              { name: "who", label: "Người thực hiện", type: "checks", required: true, options: (staff.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName })) },
            ]}
            submit="Lưu mẫu"
            done="Đã lưu mẫu việc định kỳ"
            onSubmit={(v) =>
              call("POST", "/work-templates", {
                departmentId: dept.id, jobCode: job.code, title: str(v.title), expectedOutput: str(v.output),
                checklist: str(v.checklist).split("\n").map((x) => x.trim()).filter(Boolean),
                scopeKey: str(v.scope), startWeekday: str(v.start), dueWeekday: str(v.due), evidenceRequired: v.evidence === true, assigneeIds: list(v.who),
              })
            }
            after={() => setCode("")}
          />
        )}
      </FilterBar>
      {!dept && scoped.length > 1 && <p className="mb-4 text-muted-foreground">Chọn một bộ phận để thêm mẫu hoặc tạo việc cho tuần.</p>}
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(t) => t.id}
              empty="Chưa có mẫu việc định kỳ"
              cols={[
                { key: "t", header: "Việc", mobile: "title", sort: (t) => t.title, cell: (t) => <><span className="font-medium">{t.title}</span><span className="block text-xs font-normal text-muted-foreground">{t.jobCode} · {t.departmentName}{t.scopeKey ? ` · ${t.scopeKey}` : ""}</span></> },
                { key: "u", header: "Số lượng", num: true, cell: (t) => (Number(t.unitQuantity) === 1 ? "1" : `${fmtNum(t.unitQuantity)} (mẫu cũ, cần tạo lại)`) },
                { key: "d", header: "Thời gian", cell: (t) => `${WEEKDAYS[t.startWeekday]} – ${WEEKDAYS[t.dueWeekday]}` },
                { key: "w", header: "Người thực hiện", cell: (t) => t.assignees.join(", ") },
                { key: "x", header: "Thao tác", mobile: "bare", cell: (t) => <FormDialog label="Ngừng sử dụng" icon={<Archive />} title={`Ngừng sử dụng mẫu "${t.title}"?`} description="Các việc đã tạo từ mẫu này không bị ảnh hưởng." submit="Ngừng sử dụng" done="Đã ngừng sử dụng mẫu" onSubmit={() => call("DELETE", `/work-templates/${t.id}`)} /> },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
