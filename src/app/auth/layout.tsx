import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";
import { DATA_DELETION_PATH, PRIVACY_PATH } from "@/lib/legal";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <BrandLogo className="w-full max-w-xs" />
        </div>
        {children}
        <nav
          aria-label="Información legal"
          className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 text-muted-foreground text-xs"
        >
          <Link
            className="underline-offset-4 hover:underline"
            href={PRIVACY_PATH}
          >
            Política de privacidad
          </Link>
          <Link
            className="underline-offset-4 hover:underline"
            href={DATA_DELETION_PATH}
          >
            Eliminación de datos
          </Link>
        </nav>
      </div>
    </div>
  );
}
