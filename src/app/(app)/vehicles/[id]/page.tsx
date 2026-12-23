"use client";
import { Ban, Pencil, PlayCircle, Wrench } from "lucide-react";
import { use } from "react";
import { DataTable } from "@/components/app/data-table";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Facts, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { SeverityTag, Tag } from "@/components/app/status";
import { vnDate } from "@/domain/time";
import { call, type Res, useApi } from "@/lib/client";
import { fmtDate, fmtDateTime, fmtNum, SERVICE_KIND } from "@/lib/labels";
import type { getVehicle } from "@/server/services/vehicles";

type Vehicle = Res<typeof getVehicle>;

export default function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const res = useApi<Vehicle>(`/vehicles/${use(params).id}`);
  return <Load res={res}>{(v) => <Body v={v} />}</Load>;
}

function Body({ v }: { v: Vehicle }) {
  const d = v.detail!;
  const path = `/vehicles/${v.id}`;
  return (
    <>
      <PageHeader back={{ href: "/vehicles", label: "Lịch xe" }} title={`${v.plate}, ${v.name}`} description={v.usable ? <Tag tone="good">Sẵn sàng</Tag> : <Tag tone="bad">Không được xuất bến</Tag>}>
        {v.canManage && (
          <>
            <FormDialog
              label="Ghi bảo dưỡng, giấy tờ"
              icon={<Wrench />}
              variant="default"
              title="Ghi bảo dưỡng hoặc gia hạn giấy tờ"
              fields={[
                { name: "kind", label: "Loại", type: "select", required: true, options: Object.entries(SERVICE_KIND).map(([value, label]) => ({ value, label })) },
                { name: "done", label: "Ngày thực hiện", type: "date", required: true, value: vnDate() },
                { name: "next", label: "Ngày hết hạn mới hoặc lần sau", type: "date", when: (x) => str(x.kind) !== "REPAIR" },
                { name: "nextOdo", label: "Mốc km bảo dưỡng lần sau", type: "number", when: (x) => str(x.kind) === "MAINTENANCE" },
                { name: "odo", label: "Số km khi thực hiện", type: "number" },
                { name: "cost", label: "Chi phí (đồng)", type: "number" },
                { name: "note", label: "Ghi chú", type: "textarea" },
              ]}
              submit="Ghi nhận"
              done="Đã ghi nhận"
              onSubmit={(x) => call("POST", `${path}/services`, { kind: str(x.kind), doneDate: str(x.done), nextDate: str(x.next) || null, nextOdo: str(x.nextOdo) || null, odometer: str(x.odo) || null, cost: str(x.cost) || null, note: str(x.note) })}
            />
            <FormDialog label="Sửa thông tin" icon={<Pencil />} title="Sửa thông tin xe" fields={[
                { name: "name", label: "Tên xe", required: true, value: d.name },
                { name: "seats", label: "Số chỗ", type: "number", required: true, value: String(d.seats) },
                { name: "odo", label: "Số km hiện tại", type: "number", required: true, value: String(d.odometer), hint: "Chỉ sửa khi nhập sai. Không sửa được khi xe đang trong chuyến." },
                { name: "odoReason", label: "Lý do sửa số km", type: "textarea", required: true, when: (x) => str(x.odo) !== String(d.odometer) },
              ]} done="Đã cập nhật" onSubmit={(x) => call("PATCH", path, { name: str(x.name), seats: str(x.seats), ...(str(x.odo) !== String(d.odometer) ? { odometer: str(x.odo), odometerReason: str(x.odoReason) } : {}) })} />
            {d.blockedReason
              ? <FormDialog label="Cho phép sử dụng lại" icon={<PlayCircle />} title="Cho phép sử dụng lại xe" description={`Đang tạm ngừng vì: ${d.blockedReason}`} fields={[{ name: "reason", label: "Căn cứ xe đã an toàn", type: "textarea", required: true }]} submit="Cho phép sử dụng" done="Xe đã được sử dụng lại" onSubmit={(x) => call("POST", `${path}/block`, { blocked: false, reason: str(x.reason) })} />
              : <FormDialog label="Tạm ngừng xe" icon={<Ban />} title="Tạm ngừng xe" fields={[{ name: "reason", label: "Lý do", type: "textarea", required: true }]} submit="Tạm ngừng" danger done="Đã tạm ngừng xe" onSubmit={(x) => call("POST", `${path}/block`, { blocked: true, reason: str(x.reason) })} />}
          </>
        )}
      </PageHeader>
      {v.reasons.length > 0 && <Notice tone="bad" title="Xe không được xuất bến">{v.reasons.join("; ")}</Notice>}
      {v.alerts.length > 0 && <Notice tone="wait" title="Sắp đến hạn">{v.alerts.join("; ")}</Notice>}
      <Section title="Thông tin xe">
        <Facts items={[["Số chỗ", d.seats], ["Số km", fmtNum(d.odometer)], ["Hạn đăng kiểm", fmtDate(d.inspectionUntil)], ["Hạn bảo hiểm", fmtDate(d.insuranceUntil)], ["Bảo dưỡng tiếp theo", fmtDate(d.nextServiceDate)], ["Mốc km bảo dưỡng", d.nextServiceOdo === null ? null : fmtNum(d.nextServiceOdo)]]} />
      </Section>
      <Section title="Sự cố" flush>
        <DataTable rows={v.incidents} rowKey={(i) => i.id} empty="Chưa có sự cố" cols={[
          { key: "d", header: "Nội dung", mobile: "title", className: "min-w-64", cell: (i) => <>{i.description}<span className="block text-xs font-normal text-muted-foreground">{i.byName}, {fmtDateTime(i.createdAt)}</span></> },
          { key: "s", header: "Mức độ", cell: (i) => <SeverityTag value={i.severity} /> },
          { key: "r", header: "Xử lý", cell: (i) => (i.resolvedAt ? <>{i.resolution}<span className="block text-xs text-muted-foreground">{fmtDateTime(i.resolvedAt)}</span></> : <Tag tone="wait">Chưa xử lý xong</Tag>) },
          { key: "x", header: "Thao tác", mobile: "bare", cell: (i) => (v.canManage && !i.resolvedAt ? <FormDialog label="Đóng sự cố" title="Kết quả xử lý sự cố" fields={[{ name: "text", label: "Kết quả xử lý", type: "textarea", required: true }]} submit="Đóng sự cố" done="Đã đóng sự cố" onSubmit={(x) => call("POST", `/vehicle-incidents/${i.id}/resolve`, { resolution: str(x.text) })} /> : null) },
        ]} />
      </Section>
      <Section title="Kiểm tra trước chuyến" flush>
        <DataTable rows={v.checks} rowKey={(c) => c.id} pageSize={10} empty="Chưa có lần kiểm tra" cols={[
          { key: "t", header: "Thời điểm", mobile: "title", cell: (c) => <>{fmtDateTime(c.createdAt)}<span className="block text-xs font-normal text-muted-foreground">{c.byName}</span></> },
          { key: "r", header: "Kết quả", cell: (c) => <Tag tone={c.passed ? "good" : "bad"}>{c.passed ? "Đủ điều kiện" : "Không đủ điều kiện"}</Tag> },
          { key: "n", header: "Mục không đạt", cell: (c) => c.items.filter((i) => !i.ok).map((i) => i.text).join("; ") || "Không có" },
        ]} />
      </Section>
      <Section title="Bảo dưỡng và giấy tờ" flush>
        <DataTable rows={v.services} rowKey={(s) => s.id} pageSize={10} empty="Chưa có lần ghi nhận" cols={[
          { key: "k", header: "Nội dung", mobile: "title", cell: (s) => <>{SERVICE_KIND[s.kind]}{s.note && <span className="block text-xs font-normal text-muted-foreground">{s.note}</span>}</> },
          { key: "d", header: "Ngày", cell: (s) => fmtDate(s.doneDate) },
          { key: "o", header: "Số km", num: true, cell: (s) => fmtNum(s.odometer) },
          { key: "c", header: "Chi phí (đồng)", num: true, cell: (s) => fmtNum(s.cost) },
        ]} />
      </Section>
    </>
  );
}
