import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useHealth } from "@/features/health/health-queries";

export const HealthCard = () => {
  const health = useHealth();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-muted-foreground text-sm">API health</CardTitle>
      </CardHeader>
      <CardContent>
        {health.isPending && <p>Checking…</p>}
        {health.isSuccess && (
          <p className="font-mono text-success" data-testid="health-status">
            {health.data.status}
          </p>
        )}
        {health.isError && <p className="text-destructive">{health.error.message}</p>}
      </CardContent>
    </Card>
  );
};
