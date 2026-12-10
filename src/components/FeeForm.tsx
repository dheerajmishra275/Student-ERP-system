"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

export interface FeeStudentOption {
  id: number;
  admission_no: string;
  name: string;
  class_name: string;
}

export interface FeeEditRecord {
  id: number;
  student_id: number;
  total_fee: number;
  paid_amount: number;
  due_amount: number;
  payment_date: string;
  status: string;
}

export interface FeeFormState {
  errors?: string[];
}

interface FeeFormProps {
  students: FeeStudentOption[];
  editFee: FeeEditRecord | null;
  defaultDate: string;
  submitAction: (
    prevState: FeeFormState,
    formData: FormData
  ) => Promise<FeeFormState>;
}

export default function FeeForm({
  students,
  editFee,
  defaultDate,
  submitAction,
}: FeeFormProps) {
  const [state, formAction, isPending] = useActionState(submitAction, {});
  const [totalFee, setTotalFee] = useState(
    editFee ? String(editFee.total_fee) : ""
  );
  const [paidAmount, setPaidAmount] = useState(
    editFee ? String(editFee.paid_amount) : ""
  );
  const [status, setStatus] = useState(editFee ? editFee.status : "Paid");
  const [statusTouched, setStatusTouched] = useState(Boolean(editFee));

  const totalNum = Number(totalFee);
  const paidNum = Number(paidAmount);
  const dueValue =
    totalFee !== "" &&
    paidAmount !== "" &&
    Number.isFinite(totalNum) &&
    Number.isFinite(paidNum)
      ? Math.max(0, totalNum - paidNum).toFixed(2)
      : "0.00";

  const paidExceedsTotal =
    totalFee !== "" &&
    paidAmount !== "" &&
    Number.isFinite(totalNum) &&
    Number.isFinite(paidNum) &&
    paidNum > totalNum;

  const autoUpdateStatus = (nextTotal: string, nextPaid: string) => {
    if (statusTouched) return;
    const t = Number(nextTotal);
    const p = Number(nextPaid);
    if (!Number.isFinite(t) || !Number.isFinite(p)) return;
    const due = Math.max(0, t - p);
    if (due === 0 && t > 0) setStatus("Paid");
    else if (p > 0 && due > 0) setStatus("Partial");
    else setStatus("Pending");
  };

  return (
    <section className="erp-card p-4" aria-labelledby="fee-form-heading">
      <h2 id="fee-form-heading" className="h6 fw-bold mb-3">
        {editFee ? "Edit Fee Payment" : "Record Fee Payment"}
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
        {editFee && (
          <input type="hidden" name="id" value={String(editFee.id)} />
        )}

        <div className="mb-3">
          <label htmlFor="fee_student_id" className="form-label">
            Student <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <select
            id="fee_student_id"
            name="student_id"
            className="form-select"
            defaultValue={editFee ? String(editFee.student_id) : ""}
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
          <label htmlFor="total_fee" className="form-label">
            Total Fee <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            type="number"
            className="form-control"
            id="total_fee"
            name="total_fee"
            step="0.01"
            min="0.01"
            value={totalFee}
            onChange={(e) => {
              setTotalFee(e.target.value);
              autoUpdateStatus(e.target.value, paidAmount);
            }}
            placeholder="e.g. 15000"
            required
          />
        </div>

        <div className="mb-3">
          <label htmlFor="paid_amount" className="form-label">
            Paid Amount <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            type="number"
            className={`form-control ${paidExceedsTotal ? "is-invalid" : ""}`}
            id="paid_amount"
            name="paid_amount"
            step="0.01"
            min="0"
            value={paidAmount}
            onChange={(e) => {
              setPaidAmount(e.target.value);
              autoUpdateStatus(totalFee, e.target.value);
            }}
            placeholder="e.g. 10000"
            required
          />
          {paidExceedsTotal && (
            <div className="invalid-feedback">
              Paid amount cannot exceed total fee.
            </div>
          )}
        </div>

        <div className="mb-3">
          <label htmlFor="due_amount_display" className="form-label">
            Due Amount (Auto-calculated)
          </label>
          <input
            type="text"
            className="form-control bg-light fw-semibold"
            id="due_amount_display"
            value={dueValue}
            readOnly
          />
        </div>

        <div className="mb-3">
          <label htmlFor="payment_date" className="form-label">
            Payment Date <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            type="date"
            className="form-control"
            id="payment_date"
            name="payment_date"
            defaultValue={editFee ? editFee.payment_date : defaultDate}
            required
          />
        </div>

        <div className="mb-4">
          <label htmlFor="fee_status" className="form-label">
            Status <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <select
            id="fee_status"
            name="status"
            className="form-select"
            value={status}
            onChange={(e) => {
              setStatusTouched(true);
              setStatus(e.target.value);
            }}
            required
          >
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Pending">Pending</option>
          </select>
        </div>

        <div className="d-flex gap-2">
          <button
            type="submit"
            disabled={isPending || paidExceedsTotal}
            className="btn btn-primary flex-grow-1"
          >
            <i className="bi bi-check-lg me-1" aria-hidden="true" />
            {isPending
              ? "Saving..."
              : editFee
              ? "Update Record"
              : "Save Payment"}
          </button>
          {editFee && (
            <Link href="/fees" className="btn btn-outline-secondary">
              Cancel
            </Link>
          )}
        </div>
      </form>
    </section>
  );
}
