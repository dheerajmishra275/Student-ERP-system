"use client";

interface ConfirmDeleteFormProps {
  confirmMessage: string;
  action: (formData: FormData) => Promise<void>;
  children: React.ReactNode;
}

export default function ConfirmDeleteForm({
  confirmMessage,
  action,
  children,
}: ConfirmDeleteFormProps) {
  return (
    <form
      action={action}
      className="d-inline"
      onSubmit={(e) => {
        if (!window.confirm(confirmMessage)) {
          e.preventDefault();
        }
      }}
    >
      {children}
    </form>
  );
}
