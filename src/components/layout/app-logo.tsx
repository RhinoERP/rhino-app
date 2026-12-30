"use client";

import { SidebarSimpleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { BrandLogo } from "./brand-logo";

export function AppLogo() {
  const { isMobile, openMobile, state, toggleSidebar } = useSidebar();
  const expanded = isMobile ? openMobile : state === "expanded";

  return (
    <div className="flex h-14 items-center justify-between gap-2 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:justify-center">
      <div className="min-w-0 flex-1 pl-3 group-data-[collapsible=icon]:hidden">
        <BrandLogo className="w-44" />
      </div>
      <Button
        aria-expanded={expanded}
        aria-label={
          expanded ? "Cerrar menú de accesos" : "Abrir menú de accesos"
        }
        className="size-11 shrink-0 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:p-0 md:size-7"
        onClick={toggleSidebar}
        size="icon"
        type="button"
        variant="ghost"
      >
        <SidebarSimpleIcon
          aria-hidden="true"
          className="group-data-[collapsible=icon]:hidden"
          weight="duotone"
        />
        <BrandLogo
          alt=""
          className="hidden w-7 group-data-[collapsible=icon]:block"
          variant="symbol"
        />
      </Button>
    </div>
  );
}
