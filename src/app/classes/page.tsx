import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import ClassForm, { ClassFormState } from "@/components/ClassForm";
import ConfirmDeleteForm from "@/components/ConfirmDeleteForm";
import ErpShell from "@/components/ErpShell";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import {
  sbCount,
  sbDelete,
  sbInsert,
  sbSelect,
  sbUpdate,
  SupabaseUniqueError,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface ClassRow {
  id: number;
  class_name: string;
  section: string;
}

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; msg?: string; err?: string }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const editId = params.edit && /^\d+$/.test(params.edit) ? Number(params.edit) : null;

  const [classes, studentRows] = await Promise.all([
    sbSelect<ClassRow>("classes", {
      select: "id,class_name,section",
      order: "class_name.asc,section.asc",
    }),
    sbSelect<{ class_id: number }>("students", { select: "class_id" }),
  ]);

  const counts = new Map<number, number>();
  for (const st of studentRows) {
    counts.set(st.class_id, (counts.get(st.class_id) || 0) + 1);
  }

  const editClass = editId ? classes.find((c) => c.id === editId) || null : null;

  async function saveClassAction(
    _prevState: ClassFormState,
    formData: FormData
  ): Promise<ClassFormState> {
    "use server";
    await requireAdminSession();

    const id = String(formData.get("id") || "");
    const className = String(formData.get("class_name") || "").trim();
    const section = String(formData.get("section") || "")
      .trim()
      .toUpperCase();

    if (!className || !section) {
      return {
        error: "Both Class Name and Section are required.",
        values: { class_name: className, section },
      };
    }

    try {
      if (id && /^\d+$/.test(id)) {
        await sbUpdate("classes", [["id", `eq.${Number(id)}`]], {
          class_name: className,
          section,
        });
        revalidatePath("/classes");
        revalidatePath("/dashboard");
        redirect(
          `/classes?msg=${encodeURIComponent(`Updated to ${className} (Section ${section}).`)}`
        );
      } else {
        await sbInsert("classes", { class_name: className, section });
        revalidatePath("/classes");
        revalidatePath("/dashboard");
        redirect(
          `/classes?msg=${encodeURIComponent(`${className} (Section ${section}) added successfully.`)}`
        );
      }
    } catch (err) {
      if (err instanceof SupabaseUniqueError) {
        return {
          error: `${className} (Section ${section}) already exists.`,
          values: { class_name: className, section },
        };
      }
      throw err;
    }
  }

  async function deleteClassAction(formData: FormData) {
    "use server";
    await requireAdminSession();

    const id = String(formData.get("id") || "");
    if (!/^\d+$/.test(id)) redirect("/classes");
    const classId = Number(id);

    const rows = await sbSelect<ClassRow>("classes", {
      filters: [["id", `eq.${classId}`]],
      limit: 1,
    });
    if (rows.length === 0) {
      redirect("/classes?err=Class+not+found.");
    }
    const target = rows[0];
    const dependentCount = await sbCount("students", [
      ["class_id", `eq.${classId}`],
    ]);

    if (dependentCount > 0) {
      redirect(
        `/classes?err=${encodeURIComponent(
          `Cannot delete ${target.class_name} - ${target.section} because ${dependentCount} student(s) are assigned to it.`
        )}`
      );
    }

    await sbDelete("classes", [["id", `eq.${classId}`]]);
    revalidatePath("/classes");
    revalidatePath("/dashboard");
    redirect(
      `/classes?msg=${encodeURIComponent(`Deleted ${target.class_name} (Section ${target.section}).`)}`
    );
  }

  return (
    <ErpShell
      username={session.username}
      heading="Class & Section Management"
      subheading="Create, edit, and manage school classes and student capacity"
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
      {params.err && (
        <div className="alert alert-danger alert-dismissible fade show mb-3" role="alert">
          {params.err}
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
          <ClassForm
            key={editClass ? `edit-${editClass.id}` : "add"}
            editClass={editClass}
            submitAction={saveClassAction}
          />
        </div>

        <div className="col-12 col-lg-8">
          <section
            className="erp-card p-3"
            aria-labelledby="classes-table-heading"
          >
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 id="classes-table-heading" className="h6 fw-bold mb-0">
                Available Classes ({classes.length})
              </h2>
              <Link
                href="/students/add"
                className="btn btn-sm btn-outline-primary"
              >
                <i className="bi bi-person-plus me-1" aria-hidden="true" />
                Assign Student
              </Link>
            </div>

            {classes.length > 0 ? (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th>Section</th>
                      <th>Enrolled Students</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classes.map((cls) => {
                      const count = counts.get(cls.id) || 0;
                      return (
                        <tr key={cls.id}>
                          <td className="fw-semibold">{cls.class_name}</td>
                          <td>
                            <span className="badge bg-primary-subtle text-primary-emphasis">
                              Section {cls.section}
                            </span>
                          </td>
                          <td>
                            <Link
                              href={`/students?class_id=${cls.id}`}
                              className="text-decoration-none"
                            >
                              {count} student{count === 1 ? "" : "s"}
                            </Link>
                          </td>
                          <td className="text-end text-nowrap">
                            <Link
                              href={`/classes?edit=${cls.id}`}
                              className="btn btn-sm btn-outline-primary me-1"
                            >
                              <i
                                className="bi bi-pencil-square"
                                aria-hidden="true"
                              />{" "}
                              Edit
                            </Link>
                            <ConfirmDeleteForm
                              action={deleteClassAction}
                              confirmMessage={`Delete ${cls.class_name} (Section ${cls.section})?`}
                            >
                              <input
                                type="hidden"
                                name="id"
                                value={String(cls.id)}
                              />
                              <button
                                type="submit"
                                className="btn btn-sm btn-outline-danger"
                                title={
                                  count > 0
                                    ? "Cannot delete while students are assigned"
                                    : undefined
                                }
                              >
                                <i className="bi bi-trash" aria-hidden="true" />{" "}
                                Delete
                              </button>
                            </ConfirmDeleteForm>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted mb-0">
                No classes created yet. Use the form on the left to add a class.
              </p>
            )}
          </section>
        </div>
      </div>
    </ErpShell>
  );
}
