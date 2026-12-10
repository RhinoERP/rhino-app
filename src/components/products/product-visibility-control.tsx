"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import { setProductVisibilityAction } from "@/modules/inventory/actions/product.actions";
import type { Product } from "@/modules/inventory/types";

export function ProductVisibilityControl({
  orgSlug,
  product,
}: {
  orgSlug: string;
  product: Product;
}) {
  const router = useRouter();
  const [invisible, setInvisible] = useState(Boolean(product.is_invisible));
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setInvisible(Boolean(product.is_invisible));
  }, [product.is_invisible]);

  const onChange = (value: boolean) => {
    setError("");
    setInvisible(value);
    startTransition(async () => {
      try {
        const result = await setProductVisibilityAction(
          orgSlug,
          product.id,
          value
        );
        if (!result.success) {
          setInvisible(!value);
          setError(result.error ?? "No se pudo actualizar la visibilidad");
          return;
        }
        router.refresh();
      } catch {
        setInvisible(!value);
        setError("No se pudo actualizar la visibilidad");
      }
    });
  };

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-3">
        <label
          className="font-medium text-sm"
          htmlFor={`invisible-${product.id}`}
        >
          Producto invisible
        </label>
        <Switch
          checked={invisible}
          disabled={pending}
          id={`invisible-${product.id}`}
          onCheckedChange={onChange}
        />
      </div>
      <p className="text-muted-foreground text-xs">
        Solo administradores o usuarios con el permiso «Productos invisibles»
        podrán verlo en stock y en catálogos. No modifica documentos históricos.
      </p>
      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
