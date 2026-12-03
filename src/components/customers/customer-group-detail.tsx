"use client";

import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CircleCheck,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  getAccountStatus,
  summarizeGroupAccounts,
  todayInArgentina,
} from "@/modules/customers/utils/customer-group-finances";

type Props = {
  orgSlug: string;
  group: CustomerGroup;
  members: GroupMember[];
  customers: { id: string; name: string }[];
  accounts: GroupAccount[];
  canManage: boolean;
  canReadCollections: boolean;
};

type Change = Parameters<typeof changeCustomerGroupAction>[1];

function DebtOverview({
  accounts,
  today,
}: {
  accounts: GroupAccount[];
  today: string;
}) {
  const summary = summarizeGroupAccounts(accounts, today);
  if (!summary.length) {
    return (
      <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20">
        <CardContent className="flex items-center gap-3 py-5 text-emerald-700 dark:text-emerald-300">
          <CircleCheck className="size-6 shrink-0" />
          <div>
            <p className="font-semibold">Sin deuda pendiente visible</p>
            <p className="text-sm">No hay facturas abiertas para este grupo.</p>
          </div>
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {summary.map((bucket) => (
        <Card key={bucket.currency}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Situación en {bucket.currency}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-muted/60 p-4">
              <p className="text-muted-foreground text-xs">Deuda total</p>
              <p className="mt-1 font-semibold text-lg tabular-nums">
                {formatCurrency(bucket.pending, bucket.currency)}
              </p>
            </div>
            <div
              className={
                bucket.overdue > 0
                  ? "rounded-lg bg-rose-50 p-4 dark:bg-rose-950/30"
                  : "rounded-lg bg-emerald-50 p-4 dark:bg-emerald-950/20"
              }
            >
              <p
                className={
                  bucket.overdue > 0
                    ? "flex items-center gap-1 text-rose-700 text-xs dark:text-rose-300"
                    : "flex items-center gap-1 text-emerald-700 text-xs dark:text-emerald-300"
                }
              >
                <CalendarClock className="size-3.5" />
                Vencida
              </p>
              <p
                className={
                  bucket.overdue > 0
                    ? "mt-1 font-semibold text-lg text-rose-700 tabular-nums dark:text-rose-300"
                    : "mt-1 font-semibold text-emerald-700 text-lg tabular-nums dark:text-emerald-300"
                }
              >
                {formatCurrency(bucket.overdue, bucket.currency)}
              </p>
            </div>
            <div className="rounded-lg bg-sky-50 p-4 dark:bg-sky-950/30">
              <p className="text-sky-700 text-xs dark:text-sky-300">
                Por vencer
              </p>
              <p className="mt-1 font-semibold text-lg text-sky-700 tabular-nums dark:text-sky-300">
                {formatCurrency(bucket.notOverdue, bucket.currency)}
              </p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function MemberCard({
  orgSlug,
  groupId,
  member,
  accounts,
  canReadCollections,
  canManage,
  pending,
  today,
  run,
}: {
  orgSlug: string;
  groupId: string;
  member: GroupMember;
  accounts: GroupAccount[];
  canReadCollections: boolean;
  canManage: boolean;
  pending: boolean;
  today: string;
  run: (change: Change) => void;
}) {
  const summary = summarizeGroupAccounts(
    accounts.filter((account) => account.customerId === member.customer_id),
    today
  );
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary text-sm">
            {member.business_name.slice(0, 2).toLocaleUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <Link
              className="font-semibold hover:text-primary hover:underline"
              href={`/org/${orgSlug}/clientes/${member.customer_id}`}
            >
              {member.business_name}
            </Link>
            <p className="text-muted-foreground text-xs">Cliente integrante</p>
          </div>
          {canManage && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  aria-label={`Quitar a ${member.business_name} del grupo`}
                  disabled={pending}
                  size="icon"
                  variant="ghost"
                >
                  <Trash2 className="size-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Quitar integrante?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {member.business_name} dejará de pertenecer al grupo. Sus
                    facturas y cobranzas no se modificarán.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction asChild>
                    <Button
                      onClick={() =>
                        run({
                          type: "remove",
                          groupId,
                          customerId: member.customer_id,
                        })
                      }
                      variant="destructive"
                    >
                      Quitar del grupo
                    </Button>
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
        {canReadCollections && (
          <div className="space-y-2 border-t pt-4">
            {summary.length ? (
              summary.map((bucket) => (
                <div
                  className="flex flex-wrap justify-between gap-2 text-sm"
                  key={bucket.currency}
                >
                  <span className="text-muted-foreground">
                    Pendiente {bucket.currency}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(bucket.pending, bucket.currency)}
                  </span>
                  {bucket.overdue > 0 && (
                    <span className="w-full text-right text-rose-700 text-xs dark:text-rose-300">
                      Vencida: {formatCurrency(bucket.overdue, bucket.currency)}
                    </span>
                  )}
                </div>
              ))
            ) : (
              <p className="text-emerald-700 text-sm dark:text-emerald-400">
                Al día
              </p>
            )}
          </div>
        )}
        <Link
          className="flex items-center justify-between border-t pt-3 text-primary text-sm hover:underline"
          href={
            canReadCollections
              ? `/org/${orgSlug}/cobranzas?vista=cc-clientes&customer=${member.customer_id}`
              : `/org/${orgSlug}/clientes/${member.customer_id}`
          }
        >
          {canReadCollections ? "Ver cuenta corriente" : "Ver cliente"}
          <ArrowRight className="size-4" />
        </Link>
      </CardContent>
    </Card>
  );
}

function AccountStatus({
  account,
  today,
}: {
  account: GroupAccount;
  today: string;
}) {
  const status = getAccountStatus(account, today);
  const styles = {
    overdue: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
    pending: "bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300",
    paid: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  };
  const labels = { overdue: "Vencida", pending: "Por vencer", paid: "Pagada" };
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 font-medium text-xs ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

function AccountsSection({
  accounts,
  members,
  orgSlug,
  today,
}: {
  accounts: GroupAccount[];
  members: GroupMember[];
  orgSlug: string;
  today: string;
}) {
  const [filter, setFilter] = useState<"all" | "overdue" | "pending" | "paid">(
    "all"
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const names = new Map(
    members.map((member) => [member.customer_id, member.business_name])
  );
  const filtered = accounts.filter((account) => {
    const term = search.trim().toLocaleLowerCase();
    return (
      (filter === "all" || getAccountStatus(account, today) === filter) &&
      (!term ||
        names.get(account.customerId)?.toLocaleLowerCase().includes(term) ||
        account.invoiceNumber?.toLocaleLowerCase().includes(term) ||
        String(account.saleNumber ?? "").includes(term))
    );
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * pageSize;
  const visibleAccounts = filtered.slice(firstIndex, firstIndex + pageSize);
  const overdueCount = accounts.filter(
    (account) => getAccountStatus(account, today) === "overdue"
  ).length;
  const filters = [
    { value: "all", label: "Todas", count: accounts.length },
    { value: "overdue", label: "Vencidas", count: overdueCount },
    {
      value: "pending",
      label: "Por vencer",
      count: accounts.filter((a) => getAccountStatus(a, today) === "pending")
        .length,
    },
    {
      value: "paid",
      label: "Pagadas",
      count: accounts.filter((a) => getAccountStatus(a, today) === "paid")
        .length,
    },
  ] as const;
  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="flex items-center gap-2">
          <FileText className="size-5" />
          Cuenta corriente y facturas
        </CardTitle>
        <p className="text-muted-foreground text-sm">
          Comprobantes de los integrantes visibles para tu usuario. Cada cobro
          se gestiona en la cuenta individual del cliente.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {filters.map((item) => (
            <Button
              className={
                item.value === "overdue" && filter === "overdue"
                  ? "bg-rose-700 hover:bg-rose-800"
                  : ""
              }
              key={item.value}
              onClick={() => {
                setFilter(item.value);
                setPage(1);
              }}
              size="sm"
              variant={filter === item.value ? "default" : "outline"}
            >
              {item.label} ({item.count})
            </Button>
          ))}
        </div>
        <div className="relative max-w-sm">
          <Search className="-translate-y-1/2 absolute top-1/2 left-3 size-4 text-muted-foreground" />
          <Input
            aria-label="Buscar comprobantes"
            className="pl-9"
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar cliente o comprobante..."
            value={search}
          />
        </div>
        <div className="space-y-3 md:hidden">
          {visibleAccounts.map((account) => {
            const status = getAccountStatus(account, today);
            return (
              <div
                className={`space-y-3 rounded-lg border p-4 ${status === "overdue" ? "border-rose-200 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/10" : ""}`}
                key={account.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {names.get(account.customerId)}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {account.invoiceNumber ||
                        (account.saleNumber
                          ? `Venta ${account.saleNumber}`
                          : "Comprobante sin número")}
                    </p>
                  </div>
                  <AccountStatus account={account} today={today} />
                </div>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">
                    Vence {account.dueDate.slice(0, 10)}
                  </span>
                  <span
                    className={
                      status === "overdue"
                        ? "font-semibold text-rose-700 dark:text-rose-300"
                        : "font-semibold"
                    }
                  >
                    {formatCurrency(account.pendingBalance, account.currency)}
                  </span>
                </div>
                <Link
                  className="inline-flex items-center gap-1 text-primary text-sm hover:underline"
                  href={
                    status === "paid"
                      ? `/org/${orgSlug}/cobranzas?vista=cxc&customer=${account.customerId}`
                      : `/org/${orgSlug}/cobranzas?vista=cxc&cobrar=${account.id}`
                  }
                >
                  {status === "paid" ? "Ver en cobranzas" : "Cobrar"}
                  <ArrowRight className="size-4" />
                </Link>
              </div>
            );
          })}
        </div>
        <div className="hidden overflow-x-auto rounded-lg border md:block">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Cliente / comprobante</th>
                <th className="p-3 font-medium">Vencimiento</th>
                <th className="p-3 font-medium">Estado</th>
                <th className="p-3 text-right font-medium">Importe</th>
                <th className="p-3 text-right font-medium">Saldo</th>
                <th className="p-3 font-medium">Último cobro</th>
              </tr>
            </thead>
            <tbody>
              {visibleAccounts.map((account) => {
                const status = getAccountStatus(account, today);
                return (
                  <tr
                    className={`border-t transition-colors hover:bg-muted/40 ${status === "overdue" ? "bg-rose-50/40 dark:bg-rose-950/10" : ""}`}
                    key={account.id}
                  >
                    <td className="p-3">
                      <p className="font-medium">
                        {names.get(account.customerId)}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {account.invoiceNumber ||
                          (account.saleNumber
                            ? `Venta ${account.saleNumber}`
                            : "Comprobante sin número")}
                      </p>
                      <Link
                        className="text-primary text-xs hover:underline"
                        href={
                          status === "paid"
                            ? `/org/${orgSlug}/cobranzas?vista=cxc&customer=${account.customerId}`
                            : `/org/${orgSlug}/cobranzas?vista=cxc&cobrar=${account.id}`
                        }
                      >
                        {status === "paid" ? "Ver en cobranzas" : "Cobrar"}
                      </Link>
                    </td>
                    <td
                      className={
                        status === "overdue"
                          ? "p-3 text-rose-700 dark:text-rose-300"
                          : "p-3"
                      }
                    >
                      {account.dueDate.slice(0, 10)}
                    </td>
                    <td className="p-3">
                      <AccountStatus account={account} today={today} />
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatCurrency(account.totalAmount, account.currency)}
                    </td>
                    <td
                      className={`p-3 text-right font-semibold tabular-nums ${status === "overdue" ? "text-rose-700 dark:text-rose-300" : ""}`}
                    >
                      {formatCurrency(account.pendingBalance, account.currency)}
                    </td>
                    <td className="p-3 text-muted-foreground">
                      {account.lastPaymentDate?.slice(0, 10) ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!filtered.length && (
          <p className="p-8 text-center text-muted-foreground text-sm">
            No hay comprobantes con estos filtros.
          </p>
        )}
        {filtered.length > 0 && (
          <nav
            aria-label="Paginación de cuenta corriente"
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
          >
            <p className="text-muted-foreground text-sm">
              Mostrando {firstIndex + 1}–
              {Math.min(firstIndex + pageSize, filtered.length)} de{" "}
              {filtered.length} comprobantes
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label
                className="text-muted-foreground text-sm"
                htmlFor="group-accounts-page-size"
              >
                Por página
              </label>
              <select
                className="h-8 rounded-md border bg-background px-2 text-sm"
                id="group-accounts-page-size"
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                value={pageSize}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
              <Button
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                size="sm"
                variant="outline"
              >
                Anterior
              </Button>
              <span className="min-w-20 text-center text-sm">
                Página {currentPage} de {pageCount}
              </span>
              <Button
                disabled={currentPage === pageCount}
                onClick={() => setPage(currentPage + 1)}
                size="sm"
                variant="outline"
              >
                Siguiente
              </Button>
            </div>
          </nav>
        )}
      </CardContent>
    </Card>
  );
}

export function CustomerGroupDetail({
  orgSlug,
  group,
  members,
  customers,
  accounts,
  canManage,
  canReadCollections,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(group.name);
  const [addOpen, setAddOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const today = todayInArgentina();
  const visibleCustomers = customers.filter((customer) =>
    customer.name.toLocaleLowerCase().includes(memberSearch.toLocaleLowerCase())
  );

  function run(change: Change, onSuccess?: () => void, redirectToList = false) {
    startTransition(async () => {
      const result = await changeCustomerGroupAction(orgSlug, change);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onSuccess?.();
      toast.success("Grupo actualizado");
      if (redirectToList) {
        router.push(`/org/${orgSlug}/grupos-de-clientes`);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-7">
      <div className="space-y-4">
        <Button asChild size="sm" variant="ghost">
          <Link href={`/org/${orgSlug}/grupos-de-clientes`}>
            <ArrowLeft className="size-4" />
            Volver a grupos
          </Link>
        </Button>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-muted-foreground text-xs uppercase tracking-wide">
              Grupo de clientes
            </p>
            <h1 className="font-heading text-3xl">{group.name}</h1>
            <p className="mt-1 flex items-center gap-2 text-muted-foreground text-sm">
              <UsersRound className="size-4" />
              {members.length}{" "}
              {members.length === 1 ? "integrante" : "integrantes"}
            </p>
          </div>
          {canManage && (
            <div className="flex gap-2">
              <Dialog onOpenChange={setRenameOpen} open={renameOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline">
                    <Pencil className="size-4" />
                    Renombrar
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Renombrar grupo</DialogTitle>
                    <DialogDescription>
                      Este cambio no modifica las cuentas de los clientes.
                    </DialogDescription>
                  </DialogHeader>
                  <Input
                    aria-label="Nombre del grupo"
                    maxLength={120}
                    onChange={(event) => setRenameValue(event.target.value)}
                    value={renameValue}
                  />
                  <DialogFooter>
                    <Button
                      onClick={() => setRenameOpen(false)}
                      variant="outline"
                    >
                      Cancelar
                    </Button>
                    <Button
                      disabled={pending || !renameValue.trim()}
                      onClick={() =>
                        run(
                          {
                            type: "rename",
                            groupId: group.id,
                            name: renameValue,
                          },
                          () => setRenameOpen(false)
                        )
                      }
                    >
                      Guardar
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    aria-label="Eliminar grupo"
                    size="icon"
                    variant="outline"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>¿Eliminar {group.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      El grupo dejará de existir, pero sus integrantes, facturas
                      y cobranzas no se eliminarán.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() =>
                        run(
                          { type: "delete", groupId: group.id },
                          undefined,
                          true
                        )
                      }
                    >
                      Eliminar grupo
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
      </div>

      {canReadCollections ? (
        <section aria-label="Resumen de deuda" className="space-y-3">
          <h2 className="font-heading text-xl">Resumen de deuda</h2>
          <DebtOverview accounts={accounts} today={today} />
          <p className="text-muted-foreground text-xs">
            Importes por moneda, sin compensar saldos a favor. Solo incluye
            cobranzas visibles para tu usuario.
          </p>
        </section>
      ) : (
        <p className="rounded-lg border p-4 text-muted-foreground text-sm">
          No tenés permiso para consultar cobranzas de este grupo.
        </p>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-xl">
            Integrantes{" "}
            <span className="text-muted-foreground">({members.length})</span>
          </h2>
          {canManage && (
            <Dialog onOpenChange={setAddOpen} open={addOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline">
                  <Plus className="size-4" />
                  Agregar integrante
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Agregar integrante</DialogTitle>
                  <DialogDescription>
                    Seleccioná un cliente que todavía no pertenezca a otro
                    grupo.
                  </DialogDescription>
                </DialogHeader>
                <Input
                  aria-label="Buscar cliente"
                  onChange={(event) => setMemberSearch(event.target.value)}
                  placeholder="Buscar cliente..."
                  value={memberSearch}
                />
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {visibleCustomers.map((customer) => (
                    <div
                      className="flex items-center justify-between gap-3 rounded-md border p-3"
                      key={customer.id}
                    >
                      <span className="min-w-0 truncate text-sm">
                        {customer.name}
                      </span>
                      <Button
                        disabled={pending}
                        onClick={() =>
                          run(
                            {
                              type: "add",
                              groupId: group.id,
                              customerId: customer.id,
                            },
                            () => {
                              setAddOpen(false);
                              setMemberSearch("");
                            }
                          )
                        }
                        size="sm"
                      >
                        Agregar
                      </Button>
                    </div>
                  ))}
                  {!visibleCustomers.length && (
                    <p className="p-3 text-muted-foreground text-sm">
                      No hay clientes disponibles con esa búsqueda.
                    </p>
                  )}
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>
        {members.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {members.map((member) => (
              <MemberCard
                accounts={accounts}
                canManage={canManage}
                canReadCollections={canReadCollections}
                groupId={group.id}
                key={member.customer_id}
                member={member}
                orgSlug={orgSlug}
                pending={pending}
                run={run}
                today={today}
              />
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground text-sm">
              Este grupo todavía no tiene integrantes.
            </CardContent>
          </Card>
        )}
      </section>

      {canReadCollections && (
        <section aria-label="Comprobantes">
          <AccountsSection
            accounts={accounts}
            members={members}
            orgSlug={orgSlug}
            today={today}
          />
        </section>
      )}
    </div>
  );
}
