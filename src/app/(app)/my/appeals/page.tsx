"use client";
import { Appeals } from "@/components/app/appeals";
import { PageHeader } from "@/components/app/page";

export default function MyAppeals() {
  return (
    <>
      <PageHeader title="Khiếu nại của tôi" description="Theo dõi phản hồi của phụ trách và quyết định của lãnh đạo." />
      <Appeals mine />
    </>
  );
}
