import { Link } from "@tanstack/react-router";

/** Shown for a note that doesn't exist or belongs to someone else (the API says 404 for both). */
export const NoteNotFound = () => (
  <div className="flex flex-col gap-2">
    <p className="font-medium">Note not found</p>
    <Link to="/notes" className="text-muted-foreground text-sm underline underline-offset-4">
      Back to your notes
    </Link>
  </div>
);
