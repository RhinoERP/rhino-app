import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function CustomerGroupsLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-heading text-2xl">Grupos de clientes</h1>
        <p className="text-muted-foreground text-sm">
          Consultá la situación de cada grupo y sus integrantes en un solo
          lugar.
        </p>
      </div>
      <Skeleton className="h-10 w-full max-w-sm" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {["primero", "segundo", "tercero"].map((key) => (
          <Card key={key}>
            <CardContent className="space-y-4 p-5">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
