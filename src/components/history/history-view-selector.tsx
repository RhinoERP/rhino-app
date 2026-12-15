"use client";

import { parseAsInteger, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

export function HistoryViewSelector() {
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useQueryStates(
    {
      vista: parseAsStringLiteral(["lista", "agrupada"]).withDefault("lista"),
      page: parseAsInteger.withDefault(1),
    },
    { shallow: false, startTransition }
  );
  return (
    <fieldset aria-label="Vista de comprobantes" className="flex gap-1">
      <Button
        aria-pressed={query.vista === "lista"}
        disabled={pending}
        onClick={() => setQuery({ vista: null, page: 1 })}
        size="sm"
        variant={query.vista === "lista" ? "default" : "outline"}
      >
        Lista
      </Button>
      <Button
        aria-pressed={query.vista === "agrupada"}
        disabled={pending}
        onClick={() => setQuery({ vista: "agrupada", page: 1 })}
        size="sm"
        variant={query.vista === "agrupada" ? "default" : "outline"}
      >
        Agrupada
      </Button>
    </fieldset>
  );
}
