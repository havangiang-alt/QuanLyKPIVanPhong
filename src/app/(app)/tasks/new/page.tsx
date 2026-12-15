"use client";
import { useSearchParams } from "next/navigation";
import { Load } from "@/components/app/page";
import type { Detail } from "@/components/app/task-detail";
import { TaskForm } from "@/components/app/task-form";
import { useApi } from "@/lib/client";

export default function NewTask() {
  const sp = useSearchParams();
  const edit = sp.get("edit");
  const res = useApi<Detail>(edit ? `/tasks/${edit}` : null, { revalidateOnFocus: false });
  if (!edit) return <TaskForm dept={sp.get("dept")} week={sp.get("week")} />;
  return <Load res={res}>{(t) => <TaskForm key={t.id} edit={t} dept={t.departmentId} week={t.workWeekStart} />}</Load>;
}
