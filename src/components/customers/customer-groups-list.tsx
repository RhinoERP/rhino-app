"use client";

import { ArrowRight, Plus, Search, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import { changeCustomerGroupAction } from "@/modules/customers/actions/customer-groups.action";
import type {
  CustomerGroup,
  GroupMember,
} from "@/modules/customers/service/customer-groups.service";
import {
  type GroupAccount,
  summarizeGroupAccounts,
  todayInArgentina,
} from "@/modules/customers/utils/customer-group-finances";

type Props = {
  orgSlug: string;
  groups: CustomerGroup[];
  members: GroupMember[];
  customers: { id: string; name: string }[];
  accounts: GroupAccount[];
  canManage: boolean;
  canReadCollections: boolean;
};

function CreateGroupDialog({
  orgSlug,
  customers,
  members,
}: Pick<Props, "orgSlug" | "customers" | "members">) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const assigned = new Set(members.map((member) => member.customer_id));
  const available = customers.filter((customer) => !assigned.has(customer.id));
  const filtered = available.filter((customer) =>
    customer.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())
  );

  function create() {
    startTransition(async () => {
      const result = await changeCustomerGroupAction(orgSlug, {
        type: "create",
        name,
        customerIds: selection,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Grupo creado");
      setOpen(false);
      setName("");
      setSearch("");
      setSelection([]);
      router.refresh();
    });
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          Crear grupo
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo grupo de clientes</DialogTitle>
          <DialogDescription>
            Elegí un nombre y los clientes que formarán parte del grupo. Sus
            cuentas corrientes siguen siendo individuales.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="font-medium text-sm" htmlFor="group-name">
              Nombre
            </label>
            <Input
              id="group-name"
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ej. Sucursales del centro"
              value={name}
            />
          </div>
          <div className="space-y-2">
            <label className="font-medium text-sm" htmlFor="group-customers">
              Integrantes
            </label>
            <Input
              id="group-customers"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar cliente..."
              value={search}
            />
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
              {filtered.map((customer) => (
                <label
                  className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-muted"
                  key={customer.id}
                >
                  <input
                    checked={selection.includes(customer.id)}
                    className="size-4 accent-primary"
                    onChange={(event) =>
                      setSelection((current) =>
                        event.target.checked
                          ? [...current, customer.id]
                          : current.filter((id) => id !== customer.id)
                      )
                    }
                    type="checkbox"
                  />
                  {customer.name}
                </label>
              ))}
              {!filtered.length && (
                <p className="p-3 text-muted-foreground text-sm">
                  No hay clientes disponibles con esa búsqueda.
                </p>
              )}
            </div>
            <p className="text-muted-foreground text-xs">
              {selection.length} seleccionados
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button
            onClick={() => setOpen(false)}
            type="button"
            variant="outline"
          >
            Cancelar
          </Button>
          <Button
            disabled={pending || !name.trim() || !selection.length}
            onClick={create}
            type="button"
          >
            {pending ? "Creando..." : "Crear grupo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CustomerGroupsList({
  orgSlug,
  groups,
  members,
  customers,
  accounts,
  canManage,
  canReadCollections,
}: Props) {
  const [search, setSearch] = useState("");
  const today = todayInArgentina();
  const { membersByGroup, accountsByGroup } = useMemo(() => {
    const memberMap = new Map<string, GroupMember[]>();
    const accountMap = new Map<string, GroupAccount[]>();
    const groupByCustomer = new Map<string, string>();
    for (const member of members) {
      const groupMembers = memberMap.get(member.group_id) ?? [];
      groupMembers.push(member);
      memberMap.set(member.group_id, groupMembers);
      groupByCustomer.set(member.customer_id, member.group_id);
    }
    for (const account of accounts) {
      const groupId = groupByCustomer.get(account.customerId);
      if (groupId) {
        const groupAccounts = accountMap.get(groupId) ?? [];
        groupAccounts.push(account);
        accountMap.set(groupId, groupAccounts);
      }
    }
    return { membersByGroup: memberMap, accountsByGroup: accountMap };
  }, [members, accounts]);
  const filtered = groups.filter((group) => {
    const term = search.trim().toLocaleLowerCase();
    return (
      !term ||
      group.name.toLocaleLowerCase().includes(term) ||
      (membersByGroup
        .get(group.id)
        ?.some((member) =>
          member.business_name.toLocaleLowerCase().includes(term)
        ) ??
        false)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl">Grupos de clientes</h1>
          <p className="text-muted-foreground text-sm">
            Consultá la situación de cada grupo y sus integrantes en un solo
            lugar.
          </p>
        </div>
        {canManage && (
          <CreateGroupDialog
            customers={customers}
            members={members}
            orgSlug={orgSlug}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="-translate-y-1/2 absolute top-1/2 left-3 size-4 text-muted-foreground" />
          <Input
            aria-label="Buscar grupos"
            className="pl-9"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar grupo o integrante..."
            value={search}
          />
        </div>
        <span className="text-muted-foreground text-sm">
          {filtered.length} {filtered.length === 1 ? "grupo" : "grupos"}
        </span>
      </div>

      {filtered.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((group) => {
            const groupMembers = membersByGroup.get(group.id) ?? [];
            const summary = summarizeGroupAccounts(
              accountsByGroup.get(group.id) ?? [],
              today
            );
            const hasOverdue = summary.some((bucket) => bucket.overdue > 0);
            return (
              <Link
                className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                href={`/org/${orgSlug}/grupos-de-clientes/${group.id}`}
                key={group.id}
              >
                <Card className="h-full gap-0 overflow-hidden py-0 transition-colors group-hover:border-primary/50 group-hover:bg-accent/20">
                  <CardContent className="space-y-5 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate font-semibold text-lg">
                          {group.name}
                        </h2>
                        <p className="mt-1 flex items-center gap-1.5 text-muted-foreground text-sm">
                          <UsersRound className="size-4" />
                          {groupMembers.length}{" "}
                          {groupMembers.length === 1
                            ? "integrante"
                            : "integrantes"}
                        </p>
                      </div>
                      <ArrowRight className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
                    </div>
                    {canReadCollections ? (
                      <div className="space-y-2 border-t pt-4">
                        {summary.length ? (
                          summary.map((bucket) => (
                            <div
                              className="flex items-center justify-between gap-2 text-sm"
                              key={bucket.currency}
                            >
                              <span className="text-muted-foreground">
                                Pendiente {bucket.currency}
                              </span>
                              <span className="font-semibold tabular-nums">
                                {formatCurrency(
                                  bucket.pending,
                                  bucket.currency
                                )}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-emerald-700 text-sm dark:text-emerald-400">
                            Sin deuda pendiente visible
                          </p>
                        )}
                        {hasOverdue && (
                          <div className="rounded-md bg-rose-50 px-3 py-2 text-rose-700 text-xs dark:bg-rose-950/30 dark:text-rose-300">
                            Deuda vencida:{" "}
                            {summary
                              .filter((bucket) => bucket.overdue > 0)
                              .map((bucket) =>
                                formatCurrency(bucket.overdue, bucket.currency)
                              )
                              .join(" · ")}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="border-t pt-4 text-muted-foreground text-xs">
                        Sin acceso a cobranzas
                      </p>
                    )}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <UsersRound className="size-10 text-muted-foreground" />
            <p className="font-medium">
              {search ? "No se encontraron grupos" : "Todavía no hay grupos"}
            </p>
            <p className="text-muted-foreground text-sm">
              {search
                ? "Probá con otro nombre de grupo o integrante."
                : "Creá un grupo para reunir clientes y consultar su deuda."}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
