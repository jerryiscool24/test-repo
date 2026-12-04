import type { CreateNote, Note, UpdateNote } from "@boilerplate/shared/notes";
import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { apiClient } from "@/lib/api-client";

// Every notes request goes through these hooks. Mutations update the cached note and
// invalidate the list, so pages never refetch by hand.

const PAGE_SIZE = 10;

/** Query keys: invalidating `notesKeys.all` refreshes every notes query. */
export const notesKeys = {
  all: ["notes"] as const,
  list: () => [...notesKeys.all, "list"] as const,
  detail: (id: string) => [...notesKeys.all, "detail", id] as const,
};

/** GET /api/notes, one page at a time ("load more"). */
export const notesListQueryOptions = infiniteQueryOptions({
  queryKey: notesKeys.list(),
  queryFn: ({ pageParam, signal }) =>
    parseResponse(
      apiClient.api.notes.$get(
        { query: { limit: String(PAGE_SIZE), ...(pageParam ? { cursor: pageParam } : {}) } },
        { init: { signal } },
      ),
    ),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
});

export const useNotesList = () => useInfiniteQuery(notesListQueryOptions);

/** GET /api/notes/:id. */
export const noteQueryOptions = (id: string) =>
  queryOptions({
    queryKey: notesKeys.detail(id),
    queryFn: ({ signal }) =>
      parseResponse(apiClient.api.notes[":id"].$get({ param: { id } }, { init: { signal } })),
  });

export const useNote = (id: string) => useQuery(noteQueryOptions(id));

export const useCreateNote = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateNote) => parseResponse(apiClient.api.notes.$post({ json: input })),
    onSuccess: (note: Note) => {
      queryClient.setQueryData(notesKeys.detail(note.id), note);
      return queryClient.invalidateQueries({ queryKey: notesKeys.list() });
    },
  });
};

export const useUpdateNote = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateNote) =>
      parseResponse(apiClient.api.notes[":id"].$patch({ param: { id }, json: input })),
    onSuccess: (note: Note) => {
      queryClient.setQueryData(notesKeys.detail(id), note);
      return queryClient.invalidateQueries({ queryKey: notesKeys.list() });
    },
  });
};

export const useDeleteNote = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => parseResponse(apiClient.api.notes[":id"].$delete({ param: { id } })),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: notesKeys.detail(id) });
      return queryClient.invalidateQueries({ queryKey: notesKeys.list() });
    },
  });
};
