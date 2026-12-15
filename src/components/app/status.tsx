import {
  Archive, ArrowUpCircle, Ban, CheckCircle2, CircleDashed, CirclePause, Clock3, FileClock, FilePen, Flame, Hourglass, Lock, type LucideIcon,
  MessageSquareWarning, PlayCircle, RotateCcw, ShieldAlert, XCircle,
} from "lucide-react";
import type { ReactNode } from "react";
import { ADJUSTMENT_STATUS, APPEAL_STATUS, APPROVAL, BOOKING, DELIVERY, EMPLOYMENT, EXCEPTION_STATUS, FINDING, PRIORITY, PROPOSAL, REPORT_STATUS, SEVERITY, TASK_STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "wait" | "good" | "bad" | "lock";

/** Nhãn trạng thái: luôn có biểu tượng kèm chữ, không phân biệt chỉ bằng màu. */
export function Tag({ tone = "neutral", icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={cn(`tone-${tone} inline-flex w-fit items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap`, className)}>
      {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
      {children}
    </span>
  );
}

type Def = [Tone, LucideIcon];
const TASK: Record<string, Def> = {
  CHUA_THUC_HIEN: ["neutral", CircleDashed],
  DANG_THUC_HIEN: ["info", PlayCircle],
  CHO_XU_LY: ["bad", MessageSquareWarning],
  TAM_DUNG: ["neutral", CirclePause],
  CHO_NGHIEM_THU: ["wait", Hourglass],
  DA_NGHIEM_THU: ["good", CheckCircle2],
  DA_HUY: ["neutral", Ban],
};
const REPORT: Record<string, Def> = {
  NONE: ["neutral", CircleDashed],
  DRAFT: ["info", FilePen],
  SUBMITTED: ["wait", Hourglass],
  RETURNED: ["bad", RotateCcw],
  LOCKED: ["lock", Lock],
  SUPERSEDED: ["neutral", Archive],
};
const APPROVE: Record<string, Def> = {
  DRAFT: ["neutral", FilePen],
  PROPOSED: ["wait", Hourglass],
  APPROVED: ["good", CheckCircle2],
  REJECTED: ["bad", XCircle],
  RETIRED: ["neutral", FileClock],
  ARCHIVED: ["neutral", Archive],
};
const APPEAL: Record<string, Def> = {
  OPEN: ["wait", MessageSquareWarning],
  RESPONDED: ["info", Clock3],
  ESCALATED: ["bad", ArrowUpCircle],
  DECIDED: ["good", CheckCircle2],
  REJECTED: ["neutral", XCircle],
  RESOLVED: ["good", CheckCircle2],
};
const EXC: Record<string, Def> = { OPEN: ["wait", ShieldAlert], APPROVED: ["good", CheckCircle2], REJECTED: ["bad", XCircle] };
const EMP: Record<string, Def> = { ACTIVE: ["good", CheckCircle2], LEAVE: ["wait", CirclePause], INACTIVE: ["neutral", Archive] };

const make = (defs: Record<string, Def>, labels: Record<string, string>) =>
  function StatusTag({ value, className }: { value: string; className?: string }) {
    const [tone, icon] = defs[value] ?? ["neutral", CircleDashed];
    return <Tag tone={tone} icon={icon} className={className}>{labels[value] ?? value}</Tag>;
  };

const BOOK: Record<string, Def> = { REQUESTED: ["wait", Hourglass], APPROVED: ["good", CheckCircle2], DISPATCHED: ["info", PlayCircle], RETURNED: ["neutral", CheckCircle2], REJECTED: ["bad", XCircle], CANCELLED: ["neutral", Ban] };
const FIND: Record<string, Def> = { OPEN: ["bad", ShieldAlert], REMEDIATED: ["wait", Hourglass], CLOSED: ["good", CheckCircle2], DISMISSED: ["neutral", XCircle] };
const PROP: Record<string, Def> = { SUBMITTED: ["wait", Hourglass], APPROVED: ["good", CheckCircle2], REJECTED: ["bad", XCircle], WITHDRAWN: ["neutral", Ban] };
const DELIV: Record<string, Def> = { NOT_PROCESSED: ["wait", Hourglass], PROCESSING: ["info", PlayCircle], PROCESSED: ["good", CheckCircle2], NO_ADJUSTMENT: ["neutral", CheckCircle2] };
const SEV: Record<string, Def> = { MINOR: ["neutral", ShieldAlert], MAJOR: ["wait", ShieldAlert], CRITICAL: ["bad", ShieldAlert] };

export const BookingTag = make(BOOK, BOOKING);
export const FindingTag = make(FIND, FINDING);
export const ProposalTag = make(PROP, PROPOSAL);
export const DeliveryTag = make(DELIV, DELIVERY);
export const SeverityTag = make(SEV, SEVERITY);
export const TaskTag = make(TASK, TASK_STATUS);
export const ReportTag = make(REPORT, REPORT_STATUS);
export const ApprovalTag = make(APPROVE, APPROVAL);
export const AppealTag = make(APPEAL, APPEAL_STATUS);
export const ExceptionTag = make(EXC, EXCEPTION_STATUS);
export const AdjustmentTag = make(APPROVE, ADJUSTMENT_STATUS);
export const EmploymentTag = make(EMP, EMPLOYMENT);

export const OverdueTag = () => <Tag tone="bad" icon={Clock3}>Quá hạn</Tag>;
export const PriorityTag = ({ value }: { value: string }) =>
  value === "HIGH" || value === "URGENT" ? <Tag tone={value === "URGENT" ? "bad" : "wait"} icon={Flame}>Ưu tiên: {PRIORITY[value]}</Tag> : null;

export function GradeTag({ grade, official = true, evaluation }: { grade: string | null | undefined; official?: boolean; evaluation?: string | null }) {
  if (evaluation === "NOT_EVALUATED_VALID_ABSENCE") return <span className="tone-neutral w-fit rounded px-2 py-0.5 text-xs font-semibold">Không đánh giá</span>;
  if (!grade) return <span className="text-muted-foreground">Chưa xếp loại</span>;
  const tone = grade === "A" ? "good" : grade === "B" ? "info" : "bad";
  return (
    <span className="inline-flex flex-wrap items-center gap-1 whitespace-nowrap">
      <span className={`tone-${tone} rounded px-2 py-0.5 text-xs font-semibold`}>Loại {grade}</span>
      {!official && <span className="text-xs text-muted-foreground">tạm tính</span>}
    </span>
  );
}
