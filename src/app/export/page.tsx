import { redirect } from "next/navigation";

export default function LegacyExportRedirectPage() {
  redirect("/reports");
}
