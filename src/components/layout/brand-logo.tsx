import Image from "next/image";
import { cn } from "@/lib/utils";

export function BrandLogo({
  alt = "RhinosApp",
  className,
  variant = "horizontal",
}: {
  alt?: string;
  className?: string;
  variant?: "horizontal" | "symbol";
}) {
  const image =
    variant === "symbol"
      ? { file: "rhinosapp-symbol-v2", width: 1444, height: 787 }
      : { file: "rhinosapp-horizontal-v2", width: 1545, height: 318 };

  return (
    <span className={cn("block min-w-0 max-w-full", className)}>
      <Image
        alt={alt}
        className="h-auto w-full object-contain dark:hidden"
        height={image.height}
        src={`/images/${image.file}.svg`}
        width={image.width}
      />
      <Image
        alt={alt}
        className="hidden h-auto w-full object-contain dark:block"
        height={image.height}
        src={`/images/${image.file}-dark.svg`}
        width={image.width}
      />
    </span>
  );
}
