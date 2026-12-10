"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

export interface ExamStudentOption {
  id: number;
  admission_no: string;
  name: string;
  class_name: string;
}

export interface ExamEditRecord {
  id: number;
  student_id: number;
  exam_name: string;
  subject: string;
  max_marks: number;
  obtained_marks: number;
}

export interface ExamFormState {
  errors?: string[];
}

interface ExamFormProps {
  students: ExamStudentOption[];
  editExam: ExamEditRecord | null;
  submitAction: (
    prevState: ExamFormState,
    formData: FormData
  ) => Promise<ExamFormState>;
}

export default function ExamForm({
  students,
  editExam,
  submitAction,
}: ExamFormProps) {
  const [state, formAction, isPending] = useActionState(submitAction, {});
  const [maxMarks, setMaxMarks] = useState(
    editExam ? String(editExam.max_marks) : "100"
  );
  const [obtainedMarks, setObtainedMarks] = useState(
    editExam ? String(editExam.obtained_marks) : ""
  );

  const maxNum = Number(maxMarks);
  const obtNum = Number(obtainedMarks);
  const obtainedExceedsMax =
    maxMarks !== "" &&
    obtainedMarks !== "" &&
    Number.isFinite(maxNum) &&
    Number.isFinite(obtNum) &&
    obtNum > maxNum;

  return (
    <section className="erp-card p-4" aria-labelledby="exam-form-heading">
      <h2 id="exam-form-heading" className="h6 fw-bold mb-3">
        {editExam ? "Edit Examination Marks" : "Enter Examination Marks"}
      </h2>

      {state.errors && state.errors.length > 0 && (
        <div className="alert alert-danger py-2 small" role="alert">
          <ul className="mb-0 ps-3">
            {state.errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <form action={formAction} className="erp-validated-form">
        {editExam && (
          <input type="hidden" name="id" value={String(editExam.id)} />
        )}

        <div className="mb-3">
          <label htmlFor="exam_student_id" className="form-label">
            Student <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <select
            id="exam_student_id"
            name="student_id"
            className="form-select"
            defaultValue={editExam ? String(editExam.student_id) : ""}
            required
          >
            <option value="">Select Student...</option>
            {students.map((st) => (
              <option key={st.id} value={String(st.id)}>
                {st.admission_no} - {st.name} ({st.class_name})
              </option>
            ))}
          </select>
        </div>

        <div className="mb-3">
          <label htmlFor="exam_name" className="form-label">
            Examination Name{" "}
            <span className="text-danger" aria-hidden="true">
              *
            </span>
          </label>
          <input
            type="text"
            className="form-control"
            id="exam_name"
            name="exam_name"
            defaultValue={editExam ? editExam.exam_name : ""}
            placeholder="e.g. Mid-Term 2026"
            required
          />
        </div>

        <div className="mb-3">
          <label htmlFor="subject" className="form-label">
            Subject <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            type="text"
            className="form-control"
            id="subject"
            name="subject"
            defaultValue={editExam ? editExam.subject : ""}
            placeholder="e.g. Mathematics"
            required
          />
        </div>

        <div className="row g-2 mb-4">
          <div className="col-6">
            <label htmlFor="max_marks" className="form-label">
              Maximum Marks{" "}
              <span className="text-danger" aria-hidden="true">
                *
              </span>
            </label>
            <input
              type="number"
              className="form-control"
              id="max_marks"
              name="max_marks"
              step="0.5"
              min="1"
              value={maxMarks}
              onChange={(e) => setMaxMarks(e.target.value)}
              required
            />
          </div>

          <div className="col-6">
            <label htmlFor="obtained_marks" className="form-label">
              Obtained Marks{" "}
              <span className="text-danger" aria-hidden="true">
                *
              </span>
            </label>
            <input
              type="number"
              className={`form-control ${obtainedExceedsMax ? "is-invalid" : ""}`}
              id="obtained_marks"
              name="obtained_marks"
              step="0.5"
              min="0"
              value={obtainedMarks}
              onChange={(e) => setObtainedMarks(e.target.value)}
              placeholder="e.g. 85"
              required
            />
            {obtainedExceedsMax && (
              <div className="invalid-feedback">
                Cannot exceed maximum marks.
              </div>
            )}
          </div>
        </div>

        <div className="d-flex gap-2">
          <button
            type="submit"
            disabled={isPending || obtainedExceedsMax}
            className="btn btn-primary flex-grow-1"
          >
            <i className="bi bi-check-lg me-1" aria-hidden="true" />
            {isPending
              ? "Saving..."
              : editExam
              ? "Update Marks"
              : "Save Marks"}
          </button>
          {editExam && (
            <Link href="/exams" className="btn btn-outline-secondary">
              Cancel
            </Link>
          )}
        </div>
      </form>
    </section>
  );
}
