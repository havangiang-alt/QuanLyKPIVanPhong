"use client";
import { BellRing, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/components/app/data-table";
import { FormDialog, str } from "@/components/app/form-dialog";
import { PageHeader, Section } from "@/components/app/page";
import { Tag, type Tone } from "@/components/app/status";
import { call, type Res, useApi } from "@/lib/client";
import { fmtDateTime } from "@/lib/labels";
import type { listAnnouncements } from "@/server/services/announcements";

const LEVEL: Record<string, [string, Tone] | undefined> = { NORMAL: ["Bình thường", "neutral"], IMPORTANT: ["Quan trọng", "wait"], URGENT: ["Khẩn", "bad"] };

export default function Announcements() {
  const list = useApi<{ items: Res<typeof listAnnouncements> }>("/notifications/broadcast");
  return (
    <>
      <PageHeader title="Gửi thông báo" description="Thông báo chung gửi tới mọi tài khoản đang hoạt động, hiện ở biểu tượng chuông của từng người.">
        <FormDialog
          label="Soạn thông báo"
          icon={<Megaphone />}
          variant="default"
          size="default"
          wide
          title="Gửi thông báo tới tất cả mọi người"
          description="Sau khi gửi không sửa hoặc thu hồi được. Hãy kiểm tra kỹ nội dung."
          submit="Gửi thông báo"
          fields={[
            { name: "title", label: "Tiêu đề", required: true, wide: true, placeholder: "Ví dụ: Lịch nghỉ Tết Nguyên đán 2027", hint: "Ngắn gọn, 3–200 ký tự. Người nhận thấy tiêu đề đầu tiên." },
            { name: "body", label: "Nội dung", type: "textarea", rows: 8, required: true, wide: true, hint: "Ghi rõ việc cần biết hoặc cần làm, thời hạn, người liên hệ. Xuống dòng được giữ nguyên." },
            { name: "priority", label: "Mức độ", type: "select", required: true, value: "NORMAL", options: Object.entries(LEVEL).map(([value, l]) => ({ value, label: l![0] })), hint: "Khẩn: việc cần làm ngay. Quan trọng: cần chú ý. Còn lại chọn Bình thường." },
            { name: "requiresConfirm", label: "Yêu cầu người nhận bấm “Xác nhận đã nắm”", type: "checkbox", wide: true, hint: "Dùng khi cần biết ai đã nắm thông tin; số người xác nhận hiện ở bảng bên dưới." },
          ]}
          done={null}
          onSubmit={(v) => call<{ recipients: number }>("POST", "/notifications/broadcast", { title: str(v.title), body: str(v.body), priority: str(v.priority), requiresConfirm: v.requiresConfirm === true })}
          after={(r) => toast.success(`Đã gửi tới ${(r as { recipients: number }).recipients} người`)}
        />
      </PageHeader>
      <Section flush title="Đã gửi">
        <DataTable
          rows={list.data?.items ?? []}
          rowKey={(a) => a.id}
          empty="Chưa gửi thông báo nào."
          cols={[
            { key: "t", header: "Thời gian", sort: (a) => String(a.sentAt), cell: (a) => fmtDateTime(a.sentAt) },
            { key: "n", header: "Thông báo", mobile: "title", cell: (a) => <div className="max-w-xl"><div className="font-medium">{a.title}</div><div className="line-clamp-2 text-sm whitespace-pre-line text-muted-foreground">{a.body}</div></div> },
            { key: "p", header: "Mức độ", cell: (a) => { const [label, tone] = LEVEL[a.priority] ?? LEVEL.NORMAL!; return <Tag tone={tone}>{label}</Tag>; } },
            { key: "s", header: "Người gửi", cell: (a) => a.sender },
            { key: "r", header: "Đã đọc", cell: (a) => `${a.read}/${a.recipients}` },
            { key: "c", header: "Đã xác nhận", cell: (a) => (a.requiresConfirm ? <Tag tone={a.confirmed === a.recipients ? "good" : "wait"} icon={BellRing}>{a.confirmed}/{a.recipients}</Tag> : <span className="text-muted-foreground">không yêu cầu</span>) },
          ]}
        />
      </Section>
    </>
  );
}
