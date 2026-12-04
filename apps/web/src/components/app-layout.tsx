import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { UserMenu } from "@/features/auth/user-menu";

export const AppLayout = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-screen flex-col">
    <header className="border-b">
      <nav className="mx-auto flex h-14 max-w-4xl items-center gap-6 px-6">
        <Link to="/" className="font-semibold">
          boilerplate
        </Link>
        <div className="ml-auto">
          <UserMenu />
        </div>
      </nav>
    </header>
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">{children}</main>
    <Toaster />
  </div>
);
