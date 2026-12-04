import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

// Mount once in the root layout. Show toasts from anywhere with `toast()` from "sonner".
export const Toaster = (props: ToasterProps) => (
  <Sonner
    theme="system"
    className="toaster group"
    style={
      {
        "--normal-bg": "var(--popover)",
        "--normal-text": "var(--popover-foreground)",
        "--normal-border": "var(--border)",
      } as CSSProperties
    }
    {...props}
  />
);
