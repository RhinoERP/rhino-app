"use client";

import { debounce, parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { useTransition } from "react";

export function useCollectionFilters() {
  const [isSearching, startTransition] = useTransition();
  const [{ search, status }, setFilters] = useQueryStates(
    {
      search: parseAsString.withDefault(""),
      status: parseAsString.withDefault(""),
      page: parseAsInteger,
    },
    { shallow: false, history: "replace", scroll: false }
  );

  return {
    isSearching,
    search,
    status,
    setSearch: (value: string) =>
      setFilters(
        { search: value || null, page: null },
        { startTransition, limitUrlUpdates: value ? debounce(250) : undefined }
      ),
    setStatus: (value: string) =>
      setFilters({ status: value === "ALL" ? null : value, page: null }),
    clearFilters: () => setFilters(null, { startTransition }),
  };
}
