import {
  type CreateNote,
  createNoteSchema,
  NOTE_BODY_MAX_LENGTH,
  NOTE_TITLE_MAX_LENGTH,
} from "@boilerplate/shared/notes";
import { type FormEvent, type ReactNode, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/lib/api-error";

type FieldErrors = Partial<Record<keyof CreateNote, string[]>>;

/**
 * Create and edit form. Validates with the same schema the API uses, so most mistakes
 * are caught before a request; the API's answer (`error`) is shown above the buttons.
 */
export const NoteForm = ({
  defaultValues = { title: "", body: "" },
  submitLabel,
  isPending,
  error,
  onSubmit,
  cancel,
}: {
  defaultValues?: CreateNote;
  submitLabel: string;
  isPending: boolean;
  error: Error | null;
  onSubmit: (values: CreateNote) => void;
  /** A link back, e.g. to the list or the note. */
  cancel: ReactNode;
}) => {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = createNoteSchema.safeParse({ title: form.get("title"), body: form.get("body") });
    if (!result.success) {
      setFieldErrors(z.flattenError(result.error).fieldErrors);
      return;
    }
    setFieldErrors({});
    onSubmit(result.data);
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <FieldGroup>
        <Field data-invalid={!!fieldErrors.title}>
          <FieldLabel htmlFor="title">Title</FieldLabel>
          <Input
            id="title"
            name="title"
            defaultValue={defaultValues.title}
            maxLength={NOTE_TITLE_MAX_LENGTH}
            aria-invalid={!!fieldErrors.title}
            autoFocus
          />
          <FieldError errors={(fieldErrors.title ?? []).map((message) => ({ message }))} />
        </Field>
        <Field data-invalid={!!fieldErrors.body}>
          <FieldLabel htmlFor="body">Body</FieldLabel>
          <Textarea
            id="body"
            name="body"
            defaultValue={defaultValues.body}
            maxLength={NOTE_BODY_MAX_LENGTH}
            aria-invalid={!!fieldErrors.body}
            className="min-h-40"
          />
          <FieldError errors={(fieldErrors.body ?? []).map((message) => ({ message }))} />
        </Field>
        {error && <FieldError>{apiErrorMessage(error)}</FieldError>}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={isPending}>
            {isPending ? "Saving…" : submitLabel}
          </Button>
          {cancel}
        </div>
      </FieldGroup>
    </form>
  );
};
