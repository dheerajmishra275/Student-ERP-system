import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import ConfirmDeleteForm from "@/components/ConfirmDeleteForm";
import ErpShell from "@/components/ErpShell";
import FeeForm, { FeeEditRecord, FeeFormState } from "@/components/FeeForm";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import { sbDelete, sbInsert, sbSelect, sbUpdate } from "@/lib/supabase";
import { parseNonNegativeFloat, todayIsoDate } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface FeeJoinedRow extends FeeEditRecord {
  students: {
    admission_no: string;
    name: string;
    section: string;
    classes: { class_name: string } | null;
  } | null;
}

interface StudentRow {
  id: number;
  admission_no: string;
  name: string;
  classes: { class_name: string } | null;
}

export default async function FeesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    edit?: string;
    msg?: string;
  }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const searchQuery = (params.q || "").trim();
  const statusFilter = (params.status || "").trim();
  const editId = params.edit && /^\d+$/.test(params.edit) ? Number(params.edit) : null;

  const [rawFees, rawStudents] = await Promise.all([
    sbSelect<FeeJoinedRow>("fees", {
      select: "*,students!inner(admission_no,name,section,classes(class_name))",
      order: "payment_date.desc,id.desc",
    }),
    sbSelect<StudentRow>("students", {
      select: "id,admission_no,name,classes(class_name)",
      order: "name.asc",
    }),
  ]);

  const allFees = rawFees.map((r) => ({
    ...r,
    admission_no: r.students?.admission_no || "",
    student_name: r.students?.name || "",
    class_name: r.students?.classes?.class_name || "",
  }));

  const totalBilled = allFees.reduce((acc, r) => acc + Number(r.total_fee), 0);
  const totalCollected = allFees.reduce(
    (acc, r) => acc + Number(r.paid_amount),
    0
  );
  const totalDue = allFees.reduce((acc, r) => acc + Number(r.due_amount), 0);

  const qLower = searchQuery.toLowerCase();
  const fees = allFees.filter((item) => {
    if (
      qLower &&
      !item.student_name.toLowerCase().includes(qLower) &&
      !item.admission_no.toLowerCase().includes(qLower)
    ) {
      return false;
    }
    if (
      ["Paid", "Partial", "Pending"].includes(statusFilter) &&
      item.status !== statusFilter
    ) {
      return false;
    }
    return true;
  });

  const students = rawStudents.map((st) => ({
    id: st.id,
    admission_no: st.admission_no,
    name: st.name,
    class_name: st.classes?.class_name || "",
  }));

  const editFee = editId ? allFees.find((f) => f.id === editId) || null : null;

  async function saveFeeAction(
    _prevState: FeeFormState,
    formData: FormData
  ): Promise<FeeFormState> {
    "use server";
    await requireAdminSession();

    const id = String(formData.get("id") || "");
    const studentId = String(formData.get("student_id") || "").trim();
    const totalFee = parseNonNegativeFloat(formData.get("total_fee"));
    const paidAmount = parseNonNegativeFloat(formData.get("paid_amount"));
    const paymentDate = String(formData.get("payment_date") || "").trim();
    const status = String(formData.get("status") || "").trim();

    const errors: string[] = [];
    if (!/^\d+$/.test(studentId)) {
      errors.push("Please select a valid student.");
    } else {
      const found = await sbSelect<{ id: number }>("students", {
        select: "id",
        filters: [["id", `eq.${Number(studentId)}`]],
        limit: 1,
      });
      if (found.length === 0) errors.push("Selected student does not exist.");
    }
    if (totalFee === null || totalFee <= 0) {
      errors.push("Total Fee must be greater than 0.");
    }
    if (paidAmount === null || paidAmount < 0) {
      errors.push("Paid Amount cannot be negative.");
    }
    if (totalFee !== null && paidAmount !== null && paidAmount > totalFee) {
      errors.push("Paid Amount cannot exceed Total Fee.");
    }
    if (!paymentDate) errors.push("Payment Date is required.");
    if (!["Paid", "Partial", "Pending"].includes(status)) {
      errors.push("Please select a valid payment status.");
    }

    if (errors.length > 0 || totalFee === null || paidAmount === null) {
      return { errors };
    }

    const payload = {
      student_id: Number(studentId),
      total_fee: Number(totalFee.toFixed(2)),
      paid_amount: Number(paidAmount.toFixed(2)),
      due_amount: Number((totalFee - paidAmount).toFixed(2)),
      payment_date: paymentDate,
      status,
    };

    if (id && /^\d+$/.test(id)) {
      await sbUpdate("fees", [["id", `eq.${Number(id)}`]], payload);
      revalidatePath("/fees");
      revalidatePath("/dashboard");
      redirect("/fees?msg=Fee+record+updated+successfully.");
    } else {
      await sbInsert("fees", payload);
      revalidatePath("/fees");
      revalidatePath("/dashboard");
      redirect("/fees?msg=Fee+payment+record+saved+successfully.");
    }
  }

  async function deleteFeeAction(formData: FormData) {
    "use server";
    await requireAdminSession();
    const id = String(formData.get("id") || "");
    if (/^\d+$/.test(id)) {
      await sbDelete("fees", [["id", `eq.${Number(id)}`]]);
      revalidatePath("/fees");
      revalidatePath("/dashboard");
    }
    redirect("/fees?msg=Fee+record+deleted+successfully.");
  }

  return (
    <ErpShell
      username={session.username}
      heading="Fee Management"
      subheading="Record fee payments, auto-calculate due balances, and search receipts"
      logoutAction={logoutAction}
    >
      {params.msg && (
        <div className="alert alert-success alert-dismissible fade show mb-3" role="alert">
          {params.msg}
          <button
            type="button"
            className="btn-close"
            data-bs-dismiss="alert"
            aria-label="Close"
          />
        </div>
      )}

      <div className="row g-3 mb-4">
        <div className="col-12 col-md-4">
          <div className="erp-card p-3">
            <p className="text-muted small fw-semibold mb-1">Total Fee Billed</p>
            <h2 className="h4 fw-bold mb-0">&#8377; {totalBilled.toFixed(2)}</h2>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="erp-card p-3">
            <p className="text-muted small fw-semibold mb-1">Total Collected</p>
            <h2 className="h4 fw-bold text-success mb-0">
              &#8377; {totalCollected.toFixed(2)}
            </h2>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="erp-card p-3">
            <p className="text-muted small fw-semibold mb-1">
              Total Pending Due
            </p>
            <h2 className="h4 fw-bold text-danger mb-0">
              &#8377; {totalDue.toFixed(2)}
            </h2>
          </div>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-12 col-lg-4">
          <FeeForm
            key={editFee ? `edit-${editFee.id}` : "add"}
            students={students}
            editFee={editFee}
            defaultDate={todayIsoDate()}
            submitAction={saveFeeAction}
          />
        </div>

        <div className="col-12 col-lg-8">
          <section
            className="erp-card p-4"
            aria-labelledby="fee-records-heading"
          >
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h2 id="fee-records-heading" className="h6 fw-bold mb-0">
                Payment Records ({fees.length})
              </h2>
            </div>

            <search>
              <form
                method="get"
                action="/fees"
                className="row g-2 align-items-end mb-3"
              >
                <div className="col-12 col-md-5">
                  <label htmlFor="fee-search" className="form-label small">
                    Search Student or Admission No
                  </label>
                  <input
                    type="search"
                    id="fee-search"
                    name="q"
                    className="form-control"
                    defaultValue={searchQuery}
                    placeholder="e.g. Aarav or ADM-2026-001"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
                <div className="col-12 col-md-4">
                  <label htmlFor="status-filter" className="form-label small">
                    Filter Status
                  </label>
                  <select
                    id="status-filter"
                    name="status"
                    className="form-select"
                    defaultValue={statusFilter}
                  >
                    <option value="">All Statuses</option>
                    <option value="Paid">Paid</option>
                    <option value="Partial">Partial</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
                <div className="col-12 col-md-3 d-flex gap-2">
                  <button type="submit" className="btn btn-dark flex-grow-1">
                    Search
                  </button>
                  {(searchQuery || statusFilter) && (
                    <Link href="/fees" className="btn btn-outline-secondary">
                      Reset
                    </Link>
                  )}
                </div>
              </form>
            </search>

            {fees.length > 0 ? (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Total</th>
                      <th>Paid</th>
                      <th>Due</th>
                      <th>Date</th>
                      <th>Status</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fees.map((fee) => (
                      <tr key={fee.id}>
                        <td>
                          <div className="fw-semibold">{fee.student_name}</div>
                          <small className="text-muted">
                            {fee.admission_no} | {fee.class_name}
                          </small>
                        </td>
                        <td>&#8377; {Number(fee.total_fee).toFixed(2)}</td>
                        <td className="text-success fw-semibold">
                          &#8377; {Number(fee.paid_amount).toFixed(2)}
                        </td>
                        <td
                          className={
                            Number(fee.due_amount) > 0
                              ? "text-danger fw-semibold"
                              : ""
                          }
                        >
                          &#8377; {Number(fee.due_amount).toFixed(2)}
                        </td>
                        <td className="small">{fee.payment_date}</td>
                        <td>
                          {fee.status === "Paid" ? (
                            <span className="badge bg-success-subtle text-success-emphasis">
                              Paid
                            </span>
                          ) : fee.status === "Partial" ? (
                            <span className="badge bg-warning-subtle text-warning-emphasis">
                              Partial
                            </span>
                          ) : (
                            <span className="badge bg-danger-subtle text-danger-emphasis">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="text-end text-nowrap">
                          <Link
                            href={`/fees?edit=${fee.id}`}
                            className="btn btn-sm btn-outline-primary me-1"
                            aria-label={`Edit fee record for ${fee.student_name}`}
                          >
                            <i
                              className="bi bi-pencil-square"
                              aria-hidden="true"
                            />
                          </Link>
                          <ConfirmDeleteForm
                            action={deleteFeeAction}
                            confirmMessage={`Delete this fee payment record for ${fee.student_name}?`}
                          >
                            <input
                              type="hidden"
                              name="id"
                              value={String(fee.id)}
                            />
                            <button
                              type="submit"
                              className="btn btn-sm btn-outline-danger"
                              aria-label="Delete fee record"
                            >
                              <i className="bi bi-trash" aria-hidden="true" />
                            </button>
                          </ConfirmDeleteForm>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted mb-0">
                No fee records found matching your search.
              </p>
            )}
          </section>
        </div>
      </div>
    </ErpShell>
  );
}
