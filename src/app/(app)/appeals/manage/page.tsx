"use client";
import { Appeals } from "@/components/app/appeals";
import { PageHeader } from "@/components/app/page";

export default function ManageAppeals() {
  return (
    <>
      <PageHeader title="Xử lý khiếu nại" description="Phụ trách giải trình trước; lãnh đạo quyết định cuối cùng." />
      <Appeals mine={false} />
    </>
  );
}
