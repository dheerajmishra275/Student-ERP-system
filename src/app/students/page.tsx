import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import ConfirmDeleteForm from "@/components/ConfirmDeleteForm";
import ErpShell from "@/components/ErpShell";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import {
  FilterPair,
  safeIlikeTerm,
  sbDelete,
  sbSelect,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface StudentRow {
  id: number;
  admission_no: string;
  name: string;
  father_name: string;
  gender: string;
  dob: string;
  phone: string;
  address: string;
  class_id: number;
  section: string;
  classes: { class_name: string; section: string } | null;
}

interface ClassOption {
  id: number;
  class_name: string;
  section: string;
}

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; class_id?: string; msg?: string }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const searchQuery = (params.q || "").trim();
  const classFilter = (params.class_id || "").trim();
  const flashMsg = params.msg || "";

  const filters: FilterPair[] = [];
  if (searchQuery) {
    const term = safeIlikeTerm(searchQuery);
    filters.push(["or", `(name.ilike.${term},admission_no.ilike.${term})`]);
  }
  if (classFilter && /^\d+$/.test(classFilter)) {
    filters.push(["class_id", `eq.${Number(classFilter)}`]);
  }

  const [students, classes] = await Promise.all([
    sbSelect<StudentRow>("students", {
      select: "*,classes(class_name,section)",
      filters,
      order: "id.desc",
    }),
    sbSelect<ClassOption>("classes", {
      select: "id,class_name,section",
      order: "class_name.asc,section.asc",
    }),
  ]);

  async function deleteStudentAction(formData: FormData) {
    "use server";
    await requireAdminSession();
    const id = String(formData.get("id") || "");
    if (/^\d+$/.test(id)) {
      await sbDelete("students", [["id", `eq.${Number(id)}`]]);
      revalidatePath("/students");
      revalidatePath("/dashboard");
    }
    redirect("/students?msg=Student+deleted+successfully.");
  }

  return (
    <ErpShell
      username={session.username}
      heading="Student Management"
      subheading="Search, filter, add, edit, and remove student records"
      logoutAction={logoutAction}
    >
      {flashMsg && (
        <div className="alert alert-success alert-dismissible fade show mb-3" role="alert">
          {flashMsg}
          <button
            type="button"
            className="btn-close"
            data-bs-dismiss="alert"
            aria-label="Close"
          />
        </div>
      )}

      <div className="erp-card p-3 mb-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 className="h6 fw-bold mb-0">Filter &amp; Search Students</h2>
          <Link href="/students/add" className="btn btn-primary btn-sm">
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            Add Student
          </Link>
        </div>

        <search>
          <form method="get" action="/students" className="row g-2 align-items-end">
            <div className="col-12 col-md-5">
              <label htmlFor="student-search" className="form-label small">
                Search by Name or Admission No
              </label>
              <input
                type="search"
                id="student-search"
                name="q"
                className="form-control"
                defaultValue={searchQuery}
                placeholder="e.g. Aarav or ADM-2026-001"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
            <div className="col-12 col-md-4">
              <label htmlFor="class-filter" className="form-label small">
                Filter by Class
              </label>
              <select
                id="class-filter"
                name="class_id"
                className="form-select"
                defaultValue={classFilter}
              >
                <option value="">All Classes</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={String(cls.id)}>
                    {cls.class_name} - Section {cls.section}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-12 col-md-3 d-flex gap-2">
              <button type="submit" className="btn btn-dark flex-grow-1">
                <i className="bi bi-search me-1" aria-hidden="true" />
                Search
              </button>
              {(searchQuery || classFilter) && (
                <Link href="/students" className="btn btn-outline-secondary">
                  Reset
                </Link>
              )}
            </div>
          </form>
        </search>
      </div>

      <div className="erp-card p-3">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h2 className="h6 fw-bold mb-0">
            Registered Students ({students.length})
          </h2>
        </div>

        {students.length > 0 ? (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Admission No</th>
                  <th>Student Name</th>
                  <th>Father&apos;s Name</th>
                  <th>Gender</th>
                  <th>Date of Birth</th>
                  <th>Phone</th>
                  <th>Class &amp; Section</th>
                  <th>Address</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id}>
                    <td>
                      <span className="badge bg-light text-dark border">
                        {student.admission_no}
                      </span>
                    </td>
                    <td className="fw-semibold">{student.name}</td>
                    <td>{student.father_name}</td>
                    <td>{student.gender}</td>
                    <td>{student.dob}</td>
                    <td>{student.phone}</td>
                    <td>
                      <span className="badge bg-primary-subtle text-primary-emphasis">
                        {student.classes?.class_name} - {student.section}
                      </span>
                    </td>
                    <td className="small text-muted">{student.address}</td>
                    <td className="text-end text-nowrap">
                      <Link
                        href={`/students/${student.id}/edit`}
                        className="btn btn-sm btn-outline-primary me-1"
                      >
                        <i className="bi bi-pencil-square" aria-hidden="true" /> Edit
                      </Link>
                      <ConfirmDeleteForm
                        action={deleteStudentAction}
                        confirmMessage={`Delete student '${student.name}'? This will also remove their attendance, fee, and exam records.`}
                      >
                        <input type="hidden" name="id" value={String(student.id)} />
                        <button type="submit" className="btn btn-sm btn-outline-danger">
                          <i className="bi bi-trash" aria-hidden="true" /> Delete
                        </button>
                      </ConfirmDeleteForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-4 text-muted">
            <i className="bi bi-people fs-1 d-block mb-2" aria-hidden="true" />
            <p className="mb-2">No students match your criteria.</p>
            <Link href="/students/add" className="btn btn-primary btn-sm">
              Add First Student
            </Link>
          </div>
        )}
      </div>
    </ErpShell>
  );
}
