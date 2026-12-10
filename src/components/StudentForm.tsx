"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

export interface StudentFormValues {
  admission_no?: string;
  name?: string;
  father_name?: string;
  gender?: string;
  dob?: string;
  phone?: string;
  address?: string;
  class_id?: string | number;
  section?: string;
}

export interface StudentFormState {
  errors?: string[];
  values?: StudentFormValues;
}

interface ClassOption {
  id: number;
  class_name: string;
  section: string;
}

interface StudentFormProps {
  mode: "add" | "edit";
  classes: ClassOption[];
  initialValues?: StudentFormValues;
  submitAction: (
    prevState: StudentFormState,
    formData: FormData
  ) => Promise<StudentFormState>;
}

export default function StudentForm({
  mode,
  classes,
  initialValues = {},
  submitAction,
}: StudentFormProps) {
  const [state, formAction, isPending] = useActionState(submitAction, {
    values: initialValues,
  });
  const vals = state.values || initialValues;
  const [section, setSection] = useState(vals.section || "");

  return (
    <div className="row justify-content-center">
      <div className="col-12 col-lg-9">
        <div className="erp-card p-4">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <h2 className="h6 fw-bold mb-0">
              {mode === "edit"
                ? "Update Student Information"
                : "Student Registration Form"}
            </h2>
            <Link href="/students" className="btn btn-outline-secondary btn-sm">
              <i className="bi bi-arrow-left me-1" aria-hidden="true" />
              Back to Students
            </Link>
          </div>

          {classes.length === 0 && (
            <div className="alert alert-warning">
              Please create at least one class in{" "}
              <Link href="/classes" className="alert-link">
                Classes &amp; Sections
              </Link>{" "}
              before adding students.
            </div>
          )}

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
                <label htmlFor="admission_no" className="form-label">
                  Admission Number{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="admission_no"
                  name="admission_no"
                  defaultValue={vals.admission_no || ""}
                  placeholder="e.g. ADM-2026-009"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  required
                />
              </div>

              <div className="col-12 col-md-6">
                <label htmlFor="name" className="form-label">
                  Student Name{" "}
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

              <div className="col-12 col-md-6">
                <label htmlFor="father_name" className="form-label">
                  Father&apos;s Name{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="father_name"
                  name="father_name"
                  defaultValue={vals.father_name || ""}
                  required
                />
              </div>

              <div className="col-12 col-md-3">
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

              <div className="col-12 col-md-3">
                <label htmlFor="dob" className="form-label">
                  Date of Birth{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="date"
                  className="form-control"
                  id="dob"
                  name="dob"
                  defaultValue={vals.dob || ""}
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
                  placeholder="e.g. 9876543210"
                  required
                />
              </div>

              <div className="col-12 col-md-4">
                <label htmlFor="class_id" className="form-label">
                  Class{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <select
                  id="class_id"
                  name="class_id"
                  className="form-select"
                  defaultValue={vals.class_id ? String(vals.class_id) : ""}
                  onChange={(e) => {
                    const selected = classes.find(
                      (c) => String(c.id) === e.target.value
                    );
                    if (selected) setSection(selected.section);
                  }}
                  required
                >
                  <option value="">Select Class...</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={String(cls.id)}>
                      {cls.class_name} (Section {cls.section})
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-12 col-md-2">
                <label htmlFor="section" className="form-label">
                  Section{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="section"
                  name="section"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="A"
                  required
                />
              </div>

              <div className="col-12">
                <label htmlFor="address" className="form-label">
                  Address{" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </label>
                <textarea
                  className="form-control"
                  id="address"
                  name="address"
                  rows={2}
                  autoComplete="street-address"
                  defaultValue={vals.address || ""}
                  required
                />
              </div>
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <Link href="/students" className="btn btn-outline-secondary">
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
                  : "Register Student"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
