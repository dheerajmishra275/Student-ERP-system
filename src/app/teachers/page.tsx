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

interface TeacherRow {
  id: number;
  teacher_id: string;
  name: string;
  gender: string;
  subject: string;
  phone: string;
  email: string;
  qualification: string;
}

export default async function TeachersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; msg?: string }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const searchQuery = (params.q || "").trim();
  const flashMsg = params.msg || "";

  const filters: FilterPair[] = [];
  if (searchQuery) {
    const term = safeIlikeTerm(searchQuery);
    filters.push([
      "or",
      `(name.ilike.${term},teacher_id.ilike.${term},subject.ilike.${term})`,
    ]);
  }

  const teachers = await sbSelect<TeacherRow>("teachers", {
    filters,
    order: "id.desc",
  });

  async function deleteTeacherAction(formData: FormData) {
    "use server";
    await requireAdminSession();
    const id = String(formData.get("id") || "");
    if (/^\d+$/.test(id)) {
      await sbDelete("teachers", [["id", `eq.${Number(id)}`]]);
      revalidatePath("/teachers");
      revalidatePath("/dashboard");
    }
    redirect("/teachers?msg=Teacher+deleted+successfully.");
  }

  return (
    <ErpShell
      username={session.username}
      heading="Teacher Management"
      subheading="Manage faculty profiles, subjects, and qualifications"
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
          <h2 className="h6 fw-bold mb-0">Search Teachers</h2>
          <Link href="/teachers/add" className="btn btn-primary btn-sm">
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            Add Teacher
          </Link>
        </div>

        <search>
          <form method="get" action="/teachers" className="row g-2 align-items-end">
            <div className="col-12 col-md-8">
              <label htmlFor="teacher-search" className="form-label small">
                Search by Name, Teacher ID, or Subject
              </label>
              <input
                type="search"
                id="teacher-search"
                name="q"
                className="form-control"
                defaultValue={searchQuery}
                placeholder="e.g. Rajesh or Mathematics"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
            <div className="col-12 col-md-4 d-flex gap-2">
              <button type="submit" className="btn btn-dark flex-grow-1">
                <i className="bi bi-search me-1" aria-hidden="true" />
                Search
              </button>
              {searchQuery && (
                <Link href="/teachers" className="btn btn-outline-secondary">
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
            Registered Teachers ({teachers.length})
          </h2>
        </div>

        {teachers.length > 0 ? (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Teacher ID</th>
                  <th>Teacher Name</th>
                  <th>Gender</th>
                  <th>Subject</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Qualification</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((teacher) => (
                  <tr key={teacher.id}>
                    <td>
                      <span className="badge bg-light text-dark border">
                        {teacher.teacher_id}
                      </span>
                    </td>
                    <td className="fw-semibold">{teacher.name}</td>
                    <td>{teacher.gender}</td>
                    <td>
                      <span className="badge bg-info-subtle text-info-emphasis">
                        {teacher.subject}
                      </span>
                    </td>
                    <td>{teacher.phone}</td>
                    <td className="small">{teacher.email}</td>
                    <td className="small text-muted">{teacher.qualification}</td>
                    <td className="text-end text-nowrap">
                      <Link
                        href={`/teachers/${teacher.id}/edit`}
                        className="btn btn-sm btn-outline-primary me-1"
                      >
                        <i className="bi bi-pencil-square" aria-hidden="true" /> Edit
                      </Link>
                      <ConfirmDeleteForm
                        action={deleteTeacherAction}
                        confirmMessage={`Delete teacher '${teacher.name}'?`}
                      >
                        <input type="hidden" name="id" value={String(teacher.id)} />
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
            <i className="bi bi-person-badge fs-1 d-block mb-2" aria-hidden="true" />
            <p className="mb-2">No teachers found.</p>
            <Link href="/teachers/add" className="btn btn-primary btn-sm">
              Add First Teacher
            </Link>
          </div>
        )}
      </div>
    </ErpShell>
  );
}
