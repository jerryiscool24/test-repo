import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useLogout, useSession } from "@/features/auth/auth-queries";

/** Header actions: the signed-in user and Log out, or Log in / Sign up. */
export const UserMenu = () => {
  const session = useSession();
  const logout = useLogout();
  const navigate = useNavigate();

  if (session.isPending) return null;

  if (!session.data) {
    return (
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/login">Log in</Link>
        </Button>
        <Button asChild size="sm">
          <Link to="/sign-up">Sign up</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-4">
      {/* example:start */}
      <Link to="/notes" className="text-sm hover:text-foreground">
        Notes
      </Link>
      {/* example:end */}
      <Link to="/account" className="text-muted-foreground text-sm hover:text-foreground">
        {session.data.user.email}
      </Link>
      <Button
        variant="outline"
        size="sm"
        disabled={logout.isPending}
        onClick={() => logout.mutate(undefined, { onSuccess: () => navigate({ to: "/login" }) })}
      >
        Log out
      </Button>
    </div>
  );
};
