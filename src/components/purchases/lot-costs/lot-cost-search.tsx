"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

const SEARCH_DELAY_MS = 250;
const MAX_SEARCH_LENGTH = 100;

export function LotCostSearch({ initialSearch }: { initialSearch: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const querySearch = searchParams.get("search") ?? "";
  const [value, setValue] = useState(initialSearch);
  const normalizedValue = value.trim().slice(0, MAX_SEARCH_LENGTH);

  useEffect(() => {
    setValue(querySearch);
  }, [querySearch]);

  useEffect(() => {
    if (normalizedValue === querySearch) {
      return;
    }
    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (normalizedValue) {
        params.set("search", normalizedValue);
      } else {
        params.delete("search");
      }
      params.delete("page");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [normalizedValue, pathname, querySearch, router, searchParams]);

  return (
    <div className="max-w-lg space-y-1">
      <Input
        aria-label="Buscar producto, SKU o proveedor"
        autoComplete="off"
        maxLength={MAX_SEARCH_LENGTH}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Buscar producto, SKU o proveedor…"
        type="search"
        value={value}
      />
      <p className="text-muted-foreground text-xs">
        Los resultados se actualizan automáticamente.
      </p>
    </div>
  );
}
