import { notFound } from "next/navigation";
import type {
  HistoryGroupFilters,
  HistoryKind,
} from "@/modules/history/grouped-history";
import { getHistoryGroups } from "@/modules/history/grouped-history.service";
import { GroupedHistoryList } from "./grouped-history-list";

export async function GroupedHistorySection(props: {
  orgSlug: string;
  kind: HistoryKind;
  filters: HistoryGroupFilters;
  page: number;
  pageSize: number;
}) {
  const result = await getHistoryGroups(props);
  if (!result) {
    notFound();
  }
  return <GroupedHistoryList {...props} result={result} />;
}
