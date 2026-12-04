import type { ComponentProps, FormEvent, ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

// Building blocks shared by the auth pages: a centred card, labelled inputs and a
// helper that reads a submitted form without a form library.

export const AuthCard = ({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) => (
  <div className="mx-auto flex w-full max-w-sm flex-col gap-4">
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
    {footer && <p className="text-center text-muted-foreground text-sm">{footer}</p>}
  </div>
);

export const TextField = ({
  label,
  id,
  ...props
}: ComponentProps<typeof Input> & { label: string; id: string }) => (
  <Field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Input id={id} name={id} required {...props} />
  </Field>
);

/** The error of a failed mutation, shown above the submit button. */
export const FormError = ({ error }: { error: Error | null }) =>
  error ? <FieldError>{error.message}</FieldError> : null;

/** Calls `onValues` with the form's fields as strings, keyed by input name. */
export const handleForm =
  (onValues: (values: Record<string, string>) => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string") values[name] = value;
    }
    onValues(values);
  };
