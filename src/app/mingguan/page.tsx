import { redirect } from "next/navigation";

export default function LegacyWeeklyRedirectPage() {
  redirect("/summary/weekly");
}
