import { BrandLogo } from "@/components/layout/brand-logo";

type WelcomeHomeProps = {
  userName: string;
};

export function WelcomeHome({ userName }: WelcomeHomeProps) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6">
      <BrandLogo className="w-56" />
      <div className="space-y-1 text-center">
        <h1 className="font-heading font-semibold text-2xl">
          Bienvenido, {userName}
        </h1>
        <p className="text-muted-foreground text-sm">
          Seleccioná una sección del menú lateral para comenzar
        </p>
      </div>
    </div>
  );
}
