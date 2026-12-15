"use client";
import { CarFront, CheckCheck, ClipboardList, Flag, PackageCheck, Plus, TriangleAlert, XCircle } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/app/data-table";
import { FilterBar, Pick, thisWeek, useDepartments, useFilters, WeekPick, weekText } from "@/components/app/filters";
import { FormDialog, list, str } from "@/components/app/form-dialog";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { BookingTag, Tag } from "@/components/app/status";
import { addDays, vnDate } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmtDateTime, fmtNum, SEVERITY } from "@/lib/labels";
import { SAFETY_ITEMS } from "@/lib/vehicle-items";
import type { listEmployees } from "@/server/services/org";
import type { createWeekTask, listBookings, listVehicles } from "@/server/services/vehicles";

type Vehicles = Res<typeof listVehicles>;
type Booking = Res<typeof listBookings>["items"][number];
const KIND = [{ value: "NORMAL", label: "Chuyến thường" }, { value: "SPECIAL", label: "Chuyến đặc biệt, phức tạp" }];
const iso = (x: string) => `${x}:00+07:00`;

export default function VehiclesPage() {
  const { all } = useDepartments();
  const lx = all.find((d) => d.code === "LX");
  const [f, set] = useFilters({ week: thisWeek(), vehicle: "" });
  const fleet = useApi<Vehicles>("/vehicles");
  const res = useApi<Res<typeof listBookings>>(`/vehicle-bookings${qs({ from: f.week, to: addDays(f.week, 6), vehicleId: f.vehicle })}`);
  const manage = !!fleet.data?.canManage;
  const staff = useApi<Res<typeof listEmployees>>(manage && lx ? `/employees${qs({ departmentId: lx.id, status: "ACTIVE" })}` : null);
  const drivers = (staff.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName }));
  const cars = fleet.data?.items ?? [];
  const day = f.week > vnDate() ? f.week : vnDate();
  return (
    <>
      <PageHeader title="Lịch xe" description="Chuyến đi là nhật ký vận hành. Điểm KPI chỉ có khi trưởng phòng gom chuyến thành việc tuần và nghiệm thu.">
        {cars.some((c) => c.isActive) && (
          <FormDialog
            label="Đặt xe"
            icon={<CarFront />}
            variant="default"
            size="default"
            wide
            title="Đặt xe"
            fields={[
              { name: "car", label: "Xe", type: "select", required: true, options: cars.filter((c) => c.isActive).map((c) => ({ value: c.id, label: `${c.plate}, ${c.name} (${c.seats} chỗ)${c.usable ? "" : ", tạm chưa dùng được"}`, disabled: !c.usable })) },
              { name: "kind", label: "Loại chuyến", type: "select", required: true, value: "NORMAL", options: KIND },
              { name: "start", label: "Giờ đi", type: "datetime-local", required: true, value: `${day}T08:00` },
              { name: "end", label: "Giờ về dự kiến", type: "datetime-local", required: true, value: `${day}T11:00` },
              { name: "to", label: "Điểm đến", required: true },
              { name: "people", label: "Số người đi", type: "number", value: "1" },
              { name: "purpose", label: "Mục đích", type: "textarea", required: true },
            ]}
            submit="Gửi yêu cầu"
            done="Đã gửi yêu cầu, chờ trưởng phòng duyệt"
            onSubmit={(v) => call("POST", "/vehicle-bookings", { vehicleId: str(v.car), tripKind: str(v.kind), startAt: iso(str(v.start)), endAt: iso(str(v.end)), destination: str(v.to), purpose: str(v.purpose), passengers: Number(str(v.people)) || null })}
          />
        )}
        {manage && (
          <>
            <FormDialog
              label="Gom chuyến thành việc tuần"
              icon={<PackageCheck />}
              size="default"
              title="Gom chuyến thường thành việc tuần"
              description="Tất cả chuyến thường đã hoàn thành trong tuần của một lái xe được gom vào đúng một việc LX.01. Việc vẫn cần nộp kết quả và nghiệm thu."
              fields={[
                { name: "driver", label: "Lái xe", type: "select", required: true, options: drivers },
                { name: "scale", label: "Hệ số quy mô", type: "select", required: true, value: "1", options: ["1", "1.5", "2"].map((x) => ({ value: x, label: fmtNum(x) })), hint: "Khác 1 chỉ dùng được khi mã LX.01 đã có ngưỡng được duyệt." },
                { name: "why", label: "Căn cứ khối lượng", type: "textarea", required: true, when: (v) => str(v.scale) !== "1" },
              ]}
              submit={`Tạo cho ${weekText(f.week)}`}
              done="Đã gom chuyến"
              onSubmit={(v) => call<Res<typeof createWeekTask>>("POST", "/vehicles/weekly-task", { driverId: str(v.driver), weekStart: f.week, scaleFactor: str(v.scale), scaleReason: str(v.why) })}
            />
            <FormDialog
              label="Thêm xe"
              icon={<Plus />}
              size="default"
              wide
              title="Thêm xe"
              fields={[
                { name: "plate", label: "Biển số", required: true },
                { name: "name", label: "Tên xe", required: true },
                { name: "seats", label: "Số chỗ", type: "number", required: true },
                { name: "odo", label: "Số km hiện tại", type: "number", required: true, value: "0" },
                { name: "insp", label: "Hạn đăng kiểm", type: "date", hint: "Chưa có hạn thì xe không được xuất bến." },
                { name: "insu", label: "Hạn bảo hiểm", type: "date" },
                { name: "next", label: "Ngày bảo dưỡng tiếp theo", type: "date" },
                { name: "nextOdo", label: "Mốc km bảo dưỡng tiếp theo", type: "number" },
              ]}
              submit="Lưu xe"
              done="Đã thêm xe"
              onSubmit={(v) => call("POST", "/vehicles", { plate: str(v.plate), name: str(v.name), seats: str(v.seats), odometer: str(v.odo), inspectionUntil: str(v.insp) || null, insuranceUntil: str(v.insu) || null, nextServiceDate: str(v.next) || null, nextServiceOdo: str(v.nextOdo) || null })}
            />
          </>
        )}
      </PageHeader>
      <Load res={fleet}>
        {(d) => (
          <Section title="Phương tiện" flush>
            <DataTable
              rows={d.items}
              rowKey={(v) => v.id}
              empty="Chưa khai báo xe"
              cols={[
                { key: "p", header: "Xe", mobile: "title", cell: (v) => <>{d.canSeeAll ? <Link href={`/vehicles/${v.id}`} className="font-medium text-primary hover:underline">{v.plate}</Link> : <span className="font-medium">{v.plate}</span>}<span className="block text-xs font-normal text-muted-foreground">{v.name}, {v.seats} chỗ</span></> },
                { key: "s", header: "Tình trạng", cell: (v) => (!v.isActive ? <Tag>Ngừng sử dụng</Tag> : v.usable ? <Tag tone="good">Sẵn sàng</Tag> : <><Tag tone="bad" icon={TriangleAlert}>Không được xuất bến</Tag>{v.reasons.length > 0 && <span className="mt-1 block">{v.reasons.join("; ")}</span>}</>) },
                ...(d.canSeeAll ? [{ key: "a", header: "Sắp đến hạn", cell: (v: Vehicles["items"][number]) => (v.alerts.length ? v.alerts.join("; ") : <span className="text-muted-foreground">Không có</span>) }] : []),
                ...(d.isDriver || d.canManage ? [{ key: "x", header: "Thao tác", mobile: "bare" as const, cell: (v: Vehicles["items"][number]) => <Incident vehicleId={v.id} plate={v.plate} /> }] : []),
              ]}
            />
          </Section>
        )}
      </Load>
      <FilterBar>
        <WeekPick value={f.week} onChange={(week) => set({ week })} />
        <Pick label="Xe" value={f.vehicle} onChange={(vehicle) => set({ vehicle })} all="Tất cả" options={cars.map((c) => ({ value: c.id, label: c.plate }))} />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section title="Lịch trong tuần" flush>
            <DataTable
              rows={d.items}
              rowKey={(b) => b.id}
              pageSize={50}
              empty="Chưa có lịch xe trong tuần"
              cols={[
                { key: "t", header: "Thời gian", mobile: "title", sort: (b) => b.startAt, cell: (b) => <>{fmtDateTime(b.startAt)}<span className="block font-normal text-muted-foreground">đến {fmtDateTime(b.endAt)}</span></> },
                { key: "v", header: "Xe", cell: (b) => b.plate },
                { key: "d", header: "Chuyến đi", className: "min-w-56", cell: (b) => (b.detail ? <>{b.detail.destination}<span className="block text-muted-foreground">{b.detail.purpose}</span><span className="block text-xs text-muted-foreground">{b.detail.tripKind === "SPECIAL" ? "Chuyến đặc biệt, " : ""}{b.detail.requesterName} yêu cầu{b.detail.driverName ? `, ${b.detail.driverName} lái` : ""}</span></> : <span className="text-muted-foreground">Xe đã có lịch</span>) },
                { key: "s", header: "Tình trạng", cell: (b) => <><BookingTag value={b.status} />{b.detail?.returnedAt && <span className="mt-1 block text-muted-foreground">Về {fmtDateTime(b.detail.returnedAt)}, {b.detail.odoEnd! - b.detail.odoStart!} km{new Date(b.detail.returnedAt) > new Date(b.endAt) ? ", muộn hơn dự kiến" : ""}</span>}{b.detail?.taskTitle && <span className="block text-muted-foreground">Đã gom: {b.detail.taskTitle}</span>}{b.detail?.bufferReason && <span className="block text-muted-foreground">Lịch sát nhau: {b.detail.bufferReason}</span>}</> },
                { key: "x", header: "Thao tác", mobile: "bare", cell: (b) => <Actions b={b} manage={manage} drivers={drivers} odo={cars.find((c) => c.id === b.vehicleId)?.detail?.odometer ?? b.detail?.odoStart ?? 0} /> },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}

function Incident({ vehicleId, plate }: { vehicleId: string; plate: string }) {
  return (
    <FormDialog
      label="Báo sự cố"
      icon={<TriangleAlert />}
      title={`Báo sự cố xe ${plate}`}
      description="Nếu đang lái xe, hãy dừng ở nơi an toàn trước khi nhập. Sự cố nghiêm trọng sẽ tạm ngừng xe cho tới khi trưởng phòng xử lý."
      fields={[
        { name: "severity", label: "Mức độ", type: "select", required: true, options: Object.entries(SEVERITY).map(([value, label]) => ({ value, label })) },
        { name: "text", label: "Mô tả", type: "textarea", required: true },
      ]}
      submit="Gửi báo cáo"
      done="Đã báo trưởng phòng"
      onSubmit={(v) => call("POST", "/vehicle-incidents", { vehicleId, severity: str(v.severity), description: str(v.text) })}
    />
  );
}

function Actions({ b, manage, drivers, odo }: { b: Booking; manage: boolean; drivers: { value: string; label: string }[]; odo: number }) {
  const drive = b.isDriver || manage;
  return (
    <div className="flex flex-wrap gap-2 empty:hidden">
      {manage && b.status === "REQUESTED" && (
        <>
          <FormDialog
            label="Duyệt"
            icon={<CheckCheck />}
            variant="default"
            title={`Duyệt xe ${b.plate}`}
            description={`${fmtDateTime(b.startAt)} đến ${fmtDateTime(b.endAt)}, ${b.detail?.destination ?? ""}`}
            fields={[
              { name: "driver", label: "Lái xe", type: "select", required: true, options: drivers },
              { name: "kind", label: "Loại chuyến", type: "select", required: true, value: b.detail?.tripKind ?? "NORMAL", options: KIND, hint: "Chuyến đặc biệt được tính riêng, không gom vào việc tuần LX.01." },
              { name: "buffer", label: "Lý do nếu lịch sát lượt xe khác", type: "textarea", rows: 2 },
            ]}
            submit="Duyệt lịch xe"
            done="Đã duyệt và báo lái xe"
            onSubmit={(v) => call("POST", `/vehicle-bookings/${b.id}/decide`, { approve: true, driverId: str(v.driver), tripKind: str(v.kind), bufferReason: str(v.buffer) })}
          />
          <FormDialog label="Từ chối" icon={<XCircle />} title="Từ chối yêu cầu xe" fields={[{ name: "note", label: "Lý do", type: "textarea", required: true }]} submit="Từ chối" done="Đã từ chối" onSubmit={(v) => call("POST", `/vehicle-bookings/${b.id}/decide`, { approve: false, note: str(v.note) })} />
        </>
      )}
      {drive && b.status === "APPROVED" && (
        <FormDialog
          label="Kiểm tra và xuất xe"
          icon={<ClipboardList />}
          variant="default"
          title={`Kiểm tra xe ${b.plate} trước khi đi`}
          description="Đánh dấu các mục đạt. Mục trọng yếu không đạt thì xe không được đi và sẽ tạm ngừng."
          fields={[
            { name: "ok", label: "Các mục đạt", type: "checks", options: SAFETY_ITEMS.map((x) => ({ value: x.text, label: `${x.text}${x.critical ? " (trọng yếu)" : ""}` })) },
            { name: "odo", label: "Số km trên đồng hồ", type: "number", required: true, value: String(odo) },
            { name: "note", label: "Ghi chú", type: "textarea", rows: 2 },
          ]}
          submit="Xác nhận xuất xe"
          done="Đã xuất xe"
          onSubmit={(v) => call("POST", `/vehicle-bookings/${b.id}/dispatch`, { odoStart: str(v.odo), items: SAFETY_ITEMS.map((x) => ({ text: x.text, ok: list(v.ok).includes(x.text) })), note: str(v.note) })}
        >
          {(v) => SAFETY_ITEMS.some((x) => x.critical && !list(v.ok).includes(x.text)) && <Notice tone="wait" className="mb-0">Còn mục trọng yếu chưa đánh dấu đạt. Xác nhận lúc này sẽ tạm ngừng xe.</Notice>}
        </FormDialog>
      )}
      {drive && b.status === "DISPATCHED" && (
        <FormDialog
          label="Kết thúc chuyến"
          icon={<Flag />}
          variant="default"
          title="Kết thúc chuyến đi"
          description="Chỉ nhập khi xe đã dừng hẳn."
          fields={[
            { name: "odo", label: "Số km khi về", type: "number", required: true, value: String(b.detail?.odoStart ?? odo) },
            { name: "costName", label: "Khoản chi (nếu có)", placeholder: "Ví dụ: phí cầu đường" },
            { name: "cost", label: "Số tiền (đồng)", type: "number", when: (v) => !!str(v.costName).trim(), required: true },
            { name: "note", label: "Nhật ký chuyến", type: "textarea" },
          ]}
          submit="Kết thúc chuyến"
          done="Đã ghi nhật ký chuyến"
          onSubmit={(v) => call("POST", `/vehicle-bookings/${b.id}/return`, { odoEnd: str(v.odo), costs: str(v.costName).trim() ? [{ label: str(v.costName), amount: str(v.cost) }] : [], note: str(v.note) })}
        />
      )}
      {manage && b.status === "RETURNED" && b.detail?.tripKind === "SPECIAL" && !b.detail.workPackageId && b.detail.driverId && (
        <FormDialog label="Tạo việc LX.02" icon={<PackageCheck />} title="Tạo việc cho chuyến đặc biệt" description="Chuyến này được tính riêng bằng một việc LX.02 và không nằm trong việc tuần LX.01." submit="Tạo việc" done="Đã tạo việc" onSubmit={() => call("POST", "/vehicles/weekly-task", { driverId: b.detail!.driverId, weekStart: weekOf(b.startAt), bookingId: b.id })} />
      )}
      {(b.mine || manage) && ["REQUESTED", "APPROVED"].includes(b.status) && <FormDialog label="Hủy lịch" icon={<XCircle />} title="Hủy lịch xe này?" fields={[{ name: "reason", label: "Lý do", type: "textarea", required: true }]} submit="Hủy lịch" danger done="Đã hủy lịch xe" onSubmit={(v) => call("POST", `/vehicle-bookings/${b.id}/cancel`, { reason: str(v.reason) })} />}
    </div>
  );
}

const weekOf = (at: string) => {
  const d = vnDate(new Date(at));
  return addDays(d, 1 - (new Date(`${d}T00:00:00Z`).getUTCDay() || 7));
};
