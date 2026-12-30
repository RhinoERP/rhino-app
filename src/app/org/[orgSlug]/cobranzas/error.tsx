"use client";

import { captureException } from "@sentry/nextjs";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Button } from "@/components/ui/button";

export default function CollectionsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    captureException(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md space-y-3 rounded-lg border p-6 text-center">
      <h1 className="font-heading text-xl">No se pudo cargar Cobranzas</h1>
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
        type="button"
      >
        {pending ? "Cargando…" : "Reintentar"}
      </Button>
    </div>
  );
}
