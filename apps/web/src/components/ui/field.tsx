import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

// Form field building blocks (shadcn/ui "field"). They are form-library agnostic:
//   <Field data-invalid={!!error}>
//     <FieldLabel htmlFor="email">Email</FieldLabel>
//     <Input id="email" aria-invalid={!!error} />
//     <FieldDescription>We never share it.</FieldDescription>
//     <FieldError>{error}</FieldError>
//   </Field>

export const FieldSet = ({ className, ...props }: ComponentProps<"fieldset">) => (
  <fieldset
    data-slot="field-set"
    className={cn("flex flex-col gap-6 has-[>[data-slot=radio-group]]:gap-3", className)}
    {...props}
  />
);

export const FieldLegend = ({ className, ...props }: ComponentProps<"legend">) => (
  <legend data-slot="field-legend" className={cn("mb-3 font-medium", className)} {...props} />
);

export const FieldGroup = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="field-group"
    className={cn("group/field-group flex w-full flex-col gap-6", className)}
    {...props}
  />
);

const fieldVariants = cva("group/field flex w-full gap-3 data-[invalid=true]:text-destructive", {
  variants: {
    orientation: {
      vertical: "flex-col [&>*]:w-full",
      horizontal: "flex-row items-center [&>[data-slot=field-label]]:flex-auto",
    },
  },
  defaultVariants: {
    orientation: "vertical",
  },
});

export const Field = ({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof fieldVariants>) => (
  // biome-ignore lint/a11y/useSemanticElements: a fieldset can't use flex/grid layouts reliably
  <div
    role="group"
    data-slot="field"
    data-orientation={orientation}
    className={cn(fieldVariants({ orientation }), className)}
    {...props}
  />
);

export const FieldLabel = ({ className, ...props }: ComponentProps<typeof Label>) => (
  <Label
    data-slot="field-label"
    className={cn(
      "group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50",
      className,
    )}
    {...props}
  />
);

export const FieldDescription = ({ className, ...props }: ComponentProps<"p">) => (
  <p
    data-slot="field-description"
    className={cn("font-normal text-muted-foreground text-sm leading-normal", className)}
    {...props}
  />
);

type FieldErrorProps = ComponentProps<"div"> & {
  // Validation errors, e.g. from zod issues or a form library. Duplicates are shown once.
  errors?: ReadonlyArray<{ message?: string | undefined } | undefined>;
};

export const FieldError = ({ className, children, errors, ...props }: FieldErrorProps) => {
  const messages = [
    ...new Set(errors?.map((error) => error?.message).filter((message) => !!message)),
  ];
  const content =
    children ??
    (messages.length === 1 ? (
      messages[0]
    ) : messages.length > 1 ? (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {messages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    ) : null);

  if (!content) return null;

  return (
    <div
      role="alert"
      data-slot="field-error"
      className={cn("font-normal text-destructive text-sm", className)}
      {...props}
    >
      {content}
    </div>
  );
};
