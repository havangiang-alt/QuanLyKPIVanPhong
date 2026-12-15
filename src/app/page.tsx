import { redirect } from "next/navigation";
import { currentUser } from "@/server/page-session";

export default async function Home() {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (u.roles.every((r) => r === "ACCOUNTANT")) redirect("/accounting");
  // Nhân viên vào thẳng danh sách việc của mình
  redirect(u.roles.every((r) => r === "EMPLOYEE") ? "/week" : "/dashboard");
}
