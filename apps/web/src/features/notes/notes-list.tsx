import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useNotesList } from "@/features/notes/notes-queries";
import { apiErrorMessage } from "@/lib/api-error";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

export const NotesList = () => {
  const list = useNotesList();

  if (list.isPending) return <p className="text-muted-foreground">Loading notes…</p>;
  if (list.isError) return <p className="text-destructive">{apiErrorMessage(list.error)}</p>;

  const notes = list.data.pages.flatMap((page) => page.items);

  if (notes.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-4">
          <p className="text-muted-foreground">No notes yet.</p>
          <Button asChild>
            <Link to="/notes/new">Write your first note</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y rounded-xl border" data-testid="notes-list">
        {notes.map((note) => (
          <li key={note.id}>
            <Link
              to="/notes/$noteId"
              params={{ noteId: note.id }}
              className="flex items-baseline justify-between gap-4 px-4 py-3 hover:bg-accent"
            >
              <span className="truncate font-medium">{note.title}</span>
              <span className="shrink-0 text-muted-foreground text-sm">
                {formatDate(note.updatedAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {list.hasNextPage && (
        <Button
          variant="outline"
          className="self-center"
          disabled={list.isFetchingNextPage}
          onClick={() => list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
};
