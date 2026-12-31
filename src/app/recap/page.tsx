import type { Metadata } from "next";
import { getGraduationRecapData } from "@/lib/guestbookQueries";
import { RecapClient } from "@/components/recap/RecapClient";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const graduateName = process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
  return {
    title: `Graduation Recap | ${graduateName}`,
    description: `สรุปภาพถ่ายและคำอวยพรความทรงจำวันรับปริญญาของ ${graduateName}`,
  };
}

export default async function RecapPage() {
  const data = await getGraduationRecapData();
  return <RecapClient data={data} />;
}
