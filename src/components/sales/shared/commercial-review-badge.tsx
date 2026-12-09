import { Badge } from "@/components/ui/badge";

type CommercialReviewBadgeProps = {
  approved: boolean;
  compact?: boolean;
};

export function CommercialReviewBadge({
  approved,
  compact = false,
}: CommercialReviewBadgeProps) {
  let label = compact
    ? "Pendiente comercial"
    : "Pendiente de aprobación comercial";
  if (approved) {
    label = "Aprobada por comercial";
  }

  return (
    <Badge
      className={
        approved
          ? "whitespace-nowrap border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
          : "whitespace-nowrap border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
      }
      variant="outline"
    >
      {label}
    </Badge>
  );
}
