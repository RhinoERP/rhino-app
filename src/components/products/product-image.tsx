"use client";

import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const bucket = () => createClient().storage.from("product-images");
const formats = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function uploadProductImage(orgId: string, file: File) {
  const ext = formats.get(file.type);
  if (!(ext && file.size) || file.size > 5 * 1024 * 1024) {
    throw new Error("Elegí una imagen JPG, PNG o WebP de hasta 5 MB.");
  }
  const path = `${orgId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await bucket().upload(path, file);
  if (error) {
    throw new Error("No se pudo subir la imagen del producto.");
  }
  return path;
}

export async function discardProductImage(orgId: string, path?: string | null) {
  if (path?.startsWith(`${orgId}/`)) {
    // Storage RLS prevents deleting files still linked to a product.
    await bucket()
      .remove([path])
      .catch(() => {
        // A cleanup failure must not undo an already committed product.
      });
  }
}

export function ProductImage({
  path,
  file,
  name,
}: {
  path?: string | null;
  file?: File | null;
  name: string;
}) {
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) {
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const external = path?.startsWith("https://") || path?.startsWith("http://");
  const { data } = useQuery({
    queryKey: ["product-image", path],
    enabled: Boolean(path && !external && !file),
    queryFn: async () => {
      const result = await bucket().createSignedUrl(path ?? "", 3600);
      return result.data?.signedUrl ?? null;
    },
    staleTime: 300_000,
  });
  const saved = external ? path : data;
  const src = file ? preview : saved;
  if (!src) {
    return null;
  }
  return (
    <Image
      alt={name}
      className="size-32 rounded-md border object-contain"
      height={128}
      src={src}
      unoptimized
      width={128}
    />
  );
}
