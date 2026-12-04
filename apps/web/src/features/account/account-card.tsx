import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMe } from "@/features/account/account-queries";

export const AccountCard = () => {
  const me = useMe();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your account</CardTitle>
      </CardHeader>
      <CardContent>
        {me.isPending && <p>Loading…</p>}
        {me.isError && <p className="text-destructive">{me.error.message}</p>}
        {me.isSuccess && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Name</dt>
            <dd>{me.data.user.name}</dd>
            <dt className="text-muted-foreground">Email</dt>
            <dd data-testid="account-email">{me.data.user.email}</dd>
          </dl>
        )}
      </CardContent>
    </Card>
  );
};
