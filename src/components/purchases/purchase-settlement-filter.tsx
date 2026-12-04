"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PURCHASE_SETTLEMENT_LABELS } from "@/modules/purchases/historical/purchase-settlement";

export function PurchaseSettlementFilter({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string) => void;
}) {
  return (
    <Select onValueChange={onChange} value={value ?? "all"}>
      <SelectTrigger aria-label="Estado de conciliación" className="h-8 w-64">
        <SelectValue placeholder="Todos los estados" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Todos los estados</SelectItem>
        {Object.entries(PURCHASE_SETTLEMENT_LABELS).map(([status, label]) => (
          <SelectItem key={status} value={status}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
