import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import ConfirmDeleteForm from "@/components/ConfirmDeleteForm";
import ErpShell from "@/components/ErpShell";
import ExamForm, { ExamEditRecord, ExamFormState } from "@/components/ExamForm";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import { sbDelete, sbInsert, sbSelect, sbUpdate } from "@/lib/supabase";
import { parseNonNegativeFloat } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface ExamJoinedRow extends ExamEditRecord {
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

export default async function ExamsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    exam_name?: string;
    edit?: string;
    msg?: string;
  }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const searchQuery = (params.q || "").trim();
  const examFilter = (params.exam_name || "").trim();
  const editId = params.edit && /^\d+$/.test(params.edit) ? Number(params.edit) : null;

  const [rawExams, rawStudents] = await Promise.all([
    sbSelect<ExamJoinedRow>("exams", {
      select: "*,students!inner(admission_no,name,section,classes(class_name))",
      order: "exam_name.asc,subject.asc",
    }),
    sbSelect<StudentRow>("students", {
      select: "id,admission_no,name,classes(class_name)",
      order: "name.asc",
    }),
  ]);

  const allExams = rawExams.map((r) => ({
    ...r,
    admission_no: r.students?.admission_no || "",
    student_name: r.students?.name || "",
    section: r.students?.section || "",
    class_name: r.students?.classes?.class_name || "",
  }));

  const examNames = Array.from(new Set(allExams.map((e) => e.exam_name))).sort();
  const qLower = searchQuery.toLowerCase();

  const exams = allExams
    .filter((item) => {
      if (
        qLower &&
        !item.student_name.toLowerCase().includes(qLower) &&
        !item.admission_no.toLowerCase().includes(qLower) &&
        !item.subject.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      if (examFilter && item.exam_name !== examFilter) {
        return false;
      }
      return true;
    })
    .sort((a, b) =>
      `${a.exam_name}-${a.student_name}-${a.subject}`.localeCompare(
        `${b.exam_name}-${b.student_name}-${b.subject}`
      )
    );

  const grouped = new Map<string, typeof exams>();
  for (const item of exams) {
    const key = `${item.student_id}::${item.exam_name}`;
    const list = grouped.get(key) || [];
    list.push(item);
    grouped.set(key, list);
  }

  const summaries = Array.from(grouped.values())
    .map((entries) => {
      const first = entries[0];
      const totalObtained = entries.reduce(
        (acc, e) => acc + Number(e.obtained_marks),
        0
      );
      const totalMax = entries.reduce((acc, e) => acc + Number(e.max_marks), 0);
      const percentage =
        totalMax > 0
          ? Number(((totalObtained * 100) / totalMax).toFixed(2))
          : 0;
      return {
        student_id: first.student_id,
        admission_no: first.admission_no,
        student_name: first.student_name,
        class_name: first.class_name,
        exam_name: first.exam_name,
        subject_count: entries.length,
        total_obtained: totalObtained,
        total_max: totalMax,
        percentage,
      };
    })
    .sort(
      (a, b) =>
        a.exam_name.localeCompare(b.exam_name) ||
        b.percentage - a.percentage ||
        a.student_name.localeCompare(b.student_name)
    );

  const students = rawStudents.map((st) => ({
    id: st.id,
    admission_no: st.admission_no,
    name: st.name,
    class_name: st.classes?.class_name || "",
  }));

  const editExam = editId ? allExams.find((e) => e.id === editId) || null : null;

  async function saveExamAction(
    _prevState: ExamFormState,
    formData: FormData
  ): Promise<ExamFormState> {
    "use server";
    await requireAdminSession();

    const id = String(formData.get("id") || "");
    const studentId = String(formData.get("student_id") || "").trim();
    const examName = String(formData.get("exam_name") || "").trim();
    const subject = String(formData.get("subject") || "").trim();
    const maxMarks = parseNonNegativeFloat(formData.get("max_marks"));
    const obtainedMarks = parseNonNegativeFloat(formData.get("obtained_marks"));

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
    if (!examName) errors.push("Examination Name is required.");
    if (!subject) errors.push("Subject is required.");
    if (maxMarks === null || maxMarks <= 0) {
      errors.push("Maximum Marks must be greater than 0.");
    }
    if (obtainedMarks === null || obtainedMarks < 0) {
      errors.push("Obtained Marks cannot be negative.");
    }
    if (
      maxMarks !== null &&
      obtainedMarks !== null &&
      obtainedMarks > maxMarks
    ) {
      errors.push("Obtained Marks cannot exceed Maximum Marks.");
    }

    if (errors.length > 0 || maxMarks === null || obtainedMarks === null) {
      return { errors };
    }

    const payload = {
      student_id: Number(studentId),
      exam_name: examName,
      subject,
      max_marks: Number(maxMarks.toFixed(2)),
      obtained_marks: Number(obtainedMarks.toFixed(2)),
    };

    if (id && /^\d+$/.test(id)) {
      await sbUpdate("exams", [["id", `eq.${Number(id)}`]], payload);
      revalidatePath("/exams");
      redirect("/exams?msg=Examination+marks+updated+successfully.");
    } else {
      await sbInsert("exams", payload);
      revalidatePath("/exams");
      redirect("/exams?msg=Examination+marks+saved+successfully.");
    }
  }

  async function deleteExamAction(formData: FormData) {
    "use server";
    await requireAdminSession();
    const id = String(formData.get("id") || "");
    if (/^\d+$/.test(id)) {
      await sbDelete("exams", [["id", `eq.${Number(id)}`]]);
      revalidatePath("/exams");
    }
    redirect("/exams?msg=Examination+record+deleted+successfully.");
  }

  return (
    <ErpShell
      username={session.username}
      heading="Examination & Result Management"
      subheading="Enter subject marks, validate max scores, and view percentage results"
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

      <div className="row g-4">
        <div className="col-12 col-lg-4">
          <ExamForm
            key={editExam ? `edit-${editExam.id}` : "add"}
            students={students}
            editExam={editExam}
            submitAction={saveExamAction}
          />
        </div>

        <div className="col-12 col-lg-8">
          <section
            className="erp-card p-4 mb-4"
            aria-labelledby="exam-filter-heading"
          >
            <h2 id="exam-filter-heading" className="h6 fw-bold mb-3">
              Search &amp; Filter Results
            </h2>
            <search>
              <form
                method="get"
                action="/exams"
                className="row g-2 align-items-end"
              >
                <div className="col-12 col-md-5">
                  <label htmlFor="exam-search" className="form-label small">
                    Student, Admission No, or Subject
                  </label>
                  <input
                    type="search"
                    id="exam-search"
                    name="q"
                    className="form-control"
                    defaultValue={searchQuery}
                    placeholder="e.g. Aarav or Science"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
                <div className="col-12 col-md-4">
                  <label htmlFor="exam-filter" className="form-label small">
                    Examination
                  </label>
                  <select
                    id="exam-filter"
                    name="exam_name"
                    className="form-select"
                    defaultValue={examFilter}
                  >
                    <option value="">All Examinations</option>
                    {examNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-12 col-md-3 d-flex gap-2">
                  <button type="submit" className="btn btn-dark flex-grow-1">
                    Filter
                  </button>
                  {(searchQuery || examFilter) && (
                    <Link href="/exams" className="btn btn-outline-secondary">
                      Reset
                    </Link>
                  )}
                </div>
              </form>
            </search>
          </section>

          <section
            className="erp-card p-4 mb-4"
            aria-labelledby="results-summary-heading"
          >
            <h2 id="results-summary-heading" className="h6 fw-bold mb-3">
              Student Result Summary (Percentage)
            </h2>
            {summaries.length > 0 ? (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Exam</th>
                      <th>Subjects</th>
                      <th>Total Marks</th>
                      <th>Percentage</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaries.map((row) => (
                      <tr key={`${row.student_id}-${row.exam_name}`}>
                        <td>
                          <div className="fw-semibold">{row.student_name}</div>
                          <small className="text-muted">
                            {row.admission_no} | {row.class_name}
                          </small>
                        </td>
                        <td>{row.exam_name}</td>
                        <td>{row.subject_count}</td>
                        <td>
                          {row.total_obtained.toFixed(1)} /{" "}
                          {row.total_max.toFixed(1)}
                        </td>
                        <td className="fw-bold">{row.percentage.toFixed(2)}%</td>
                        <td>
                          {row.percentage >= 35 ? (
                            <span className="badge bg-success-subtle text-success-emphasis">
                              Pass
                            </span>
                          ) : (
                            <span className="badge bg-danger-subtle text-danger-emphasis">
                              Needs Improvement
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted mb-0">
                No examination results available yet.
              </p>
            )}
          </section>

          <section
            className="erp-card p-4"
            aria-labelledby="subject-marks-heading"
          >
            <h2 id="subject-marks-heading" className="h6 fw-bold mb-3">
              Subject-wise Marks ({exams.length})
            </h2>
            {exams.length > 0 ? (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Exam</th>
                      <th>Subject</th>
                      <th>Marks</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exams.map((ex) => (
                      <tr key={ex.id}>
                        <td>
                          <div className="fw-semibold">{ex.student_name}</div>
                          <small className="text-muted">{ex.admission_no}</small>
                        </td>
                        <td>{ex.exam_name}</td>
                        <td>{ex.subject}</td>
                        <td>
                          <span className="fw-semibold">
                            {Number(ex.obtained_marks).toFixed(1)}
                          </span>{" "}
                          <span className="text-muted">
                            / {Number(ex.max_marks).toFixed(1)}
                          </span>
                        </td>
                        <td className="text-end text-nowrap">
                          <Link
                            href={`/exams?edit=${ex.id}`}
                            className="btn btn-sm btn-outline-primary me-1"
                            aria-label={`Edit marks for ${ex.student_name}`}
                          >
                            <i
                              className="bi bi-pencil-square"
                              aria-hidden="true"
                            />
                          </Link>
                          <ConfirmDeleteForm
                            action={deleteExamAction}
                            confirmMessage={`Delete marks for ${ex.student_name} (${ex.subject})?`}
                          >
                            <input
                              type="hidden"
                              name="id"
                              value={String(ex.id)}
                            />
                            <button
                              type="submit"
                              className="btn btn-sm btn-outline-danger"
                              aria-label="Delete exam mark"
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
                No subject marks recorded yet.
              </p>
            )}
          </section>
        </div>
      </div>
    </ErpShell>
  );
}
