"use client";
import { use } from "react";
import { TaskDetail } from "@/components/app/task-detail";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TaskDetail id={use(params).id} mine={false} />;
}
