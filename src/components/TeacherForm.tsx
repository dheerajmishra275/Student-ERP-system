"use client";

import Link from "next/link";
import { useActionState } from "react";

export interface TeacherFormValues {
  teacher_id?: string;
  name?: string;
  gender?: string;
  subject?: string;
  phone?: string;
  email?: string;
  qualification?: string;
}

export interface TeacherFormState {
  errors?: string[];
  values?: TeacherFormValues;
}

interface TeacherFormProps {
  mode: "add" | "edit";
  initialValues?: TeacherFormValues;
  submitAction: (
    prevState: TeacherFormState,
    formData: FormData
  ) => Promise<TeacherFormState>;
}

export default function TeacherForm({
  mode,
  initialValues = {},
  submitAction,
}: TeacherFormProps) {
  const [state, formAction, isPending] = useActionState(submitAction, {
    values: initialValues,
  });
  const vals = state.values || initialValues;

  return (
    <div className="row justify-content-center">
      <div className="col-12 col-lg-8">
        <div className="erp-card p-4">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <h2 className="h6 fw-bold mb-0">
              {mode === "edit"
                ? "Update Teacher Profile"
                : "Teacher Registration Form"}
            </h2>
            <Link href="/teachers" className="btn btn-outline-secondary btn-sm">
              <i className="bi bi-arrow-left me-1" aria-hidden="true" />
              Back to Teachers
            </Link>
          </div>

          {state.errors && state.errors.length > 0 && (
            <div className="alert alert-danger" role="alert">
              <ul className="mb-0 ps-3">
                {state.errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <form action={formAction} className="erp-validated-form">
            <div className="row g-3">
              <div className="col-12 col-md-6">
                <label htmlFor="teacher_id" className="form-label">
                  Teacher ID{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="teacher_id"
                  name="teacher_id"
                  defaultValue={vals.teacher_id || ""}
                  placeholder="e.g. TCH-106"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  required
                />
              </div>

              <div className="col-12 col-md-6">
                <label htmlFor="name" className="form-label">
                  Teacher Name{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="name"
                  name="name"
                  defaultValue={vals.name || ""}
                  autoComplete="name"
                  required
                />
              </div>

              <div className="col-12 col-md-4">
                <label htmlFor="gender" className="form-label">
                  Gender{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <select
                  id="gender"
                  name="gender"
                  className="form-select"
                  defaultValue={vals.gender || ""}
                  required
                >
                  <option value="">Select...</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="col-12 col-md-8">
                <label htmlFor="subject" className="form-label">
                  Subject{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="subject"
                  name="subject"
                  defaultValue={vals.subject || ""}
                  placeholder="e.g. Mathematics"
                  required
                />
              </div>

              <div className="col-12 col-md-6">
                <label htmlFor="phone" className="form-label">
                  Phone Number{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="tel"
                  className="form-control"
                  id="phone"
                  name="phone"
                  defaultValue={vals.phone || ""}
                  inputMode="tel"
                  autoComplete="tel"
                  pattern="[0-9+\-\s()]{7,20}"
                  required
                />
              </div>

              <div className="col-12 col-md-6">
                <label htmlFor="email" className="form-label">
                  Email Address{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="email"
                  className="form-control"
                  id="email"
                  name="email"
                  defaultValue={vals.email || ""}
                  autoComplete="email"
                  spellCheck={false}
                  required
                />
              </div>

              <div className="col-12">
                <label htmlFor="qualification" className="form-label">
                  Qualification{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="qualification"
                  name="qualification"
                  defaultValue={vals.qualification || ""}
                  placeholder="e.g. M.Sc., B.Ed."
                  required
                />
              </div>
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <Link href="/teachers" className="btn btn-outline-secondary">
                Cancel
              </Link>
              <button
                type="submit"
                disabled={isPending}
                className="btn btn-primary"
              >
                <i className="bi bi-check-lg me-1" aria-hidden="true" />
                {isPending
                  ? "Saving..."
                  : mode === "edit"
                  ? "Save Changes"
                  : "Add Teacher"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
