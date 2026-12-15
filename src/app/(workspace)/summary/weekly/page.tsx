import {
  SummaryPageView,
  type SummarySearchParams,
} from "@/components/summary/summary-page-loader";

export default function WeeklySummaryPage({
  searchParams,
}: {
  searchParams: Promise<SummarySearchParams>;
}) {
  return (
    <SummaryPageView
      searchParams={searchParams}
      fallbackPath="/summary/weekly"
    />
  );
}
