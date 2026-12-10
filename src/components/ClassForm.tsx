"use client";

import Link from "next/link";
import { useActionState } from "react";

export interface ClassFormState {
  error?: string;
  values?: { class_name?: string; section?: string };
}

interface ClassFormProps {
  editClass: { id: number; class_name: string; section: string } | null;
  submitAction: (
    prevState: ClassFormState,
    formData: FormData
  ) => Promise<ClassFormState>;
}

export default function ClassForm({ editClass, submitAction }: ClassFormProps) {
  const [state, formAction, isPending] = useActionState(submitAction, {
    values: editClass
      ? { class_name: editClass.class_name, section: editClass.section }
      : {},
  });
  const vals = state.values || {};

  return (
    <section className="erp-card p-4" aria-labelledby="class-form-heading">
      <h2 id="class-form-heading" className="h6 fw-bold mb-3">
        {editClass ? "Edit Class & Section" : "Add New Class"}
      </h2>

      {state.error && (
        <div className="alert alert-danger py-2 small" role="alert">
          {state.error}
        </div>
      )}

      <form action={formAction} className="erp-validated-form">
        {editClass && (
          <input type="hidden" name="id" value={String(editClass.id)} />
        )}

        <div className="mb-3">
          <label htmlFor="class_name" className="form-label">
            Class Name <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            type="text"
            className="form-control"
            id="class_name"
            name="class_name"
            defaultValue={vals.class_name || ""}
            placeholder="e.g. Class 6"
            required
          />
        </div>

        <div className="mb-4">
          <label htmlFor="section" className="form-label">
            Section <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            type="text"
            className="form-control"
            id="section"
            name="section"
            defaultValue={vals.section || ""}
            placeholder="e.g. A"
            maxLength={10}
            required
          />
        </div>

        <div className="d-flex gap-2">
          <button
            type="submit"
            disabled={isPending}
            className="btn btn-primary flex-grow-1"
          >
            <i className="bi bi-check-lg me-1" aria-hidden="true" />
            {isPending
              ? "Saving..."
              : editClass
              ? "Update Class"
              : "Add Class"}
          </button>
          {editClass && (
            <Link href="/classes" className="btn btn-outline-secondary">
              Cancel
            </Link>
          )}
        </div>
      </form>
    </section>
  );
}
