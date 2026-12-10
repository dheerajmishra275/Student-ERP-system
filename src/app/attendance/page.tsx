import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import AttendanceSheet, {
  MarkStudentItem,
} from "@/components/AttendanceSheet";
import ErpShell from "@/components/ErpShell";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import { FilterPair, sbSelect, sbUpsert } from "@/lib/supabase";
import { todayIsoDate } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface ClassOption {
  id: number;
  class_name: string;
  section: string;
}

interface AttendanceLogRow {
  id: number;
  attendance_date: string;
  status: "Present" | "Absent";
  students: {
    admission_no: string;
    name: string;
    class_id: number;
    classes: { class_name: string; section: string } | null;
  } | null;
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    class_id?: string;
    attendance_date?: string;
    view_date?: string;
    view_class_id?: string;
    msg?: string;
  }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const classes = await sbSelect<ClassOption>("classes", {
    select: "id,class_name,section",
    order: "class_name.asc,section.asc",
  });

  const selectedDate = (params.attendance_date || todayIsoDate()).trim();
  const selectedClassId =
    params.class_id || (classes.length > 0 ? String(classes[0].id) : "");

  const viewDate = (params.view_date || selectedDate).trim();
  const viewClassId = (params.view_class_id || "").trim();

  let markStudents: MarkStudentItem[] = [];
  let hasExistingRecords = false;

  if (selectedClassId && /^\d+$/.test(selectedClassId)) {
    const [classStudents, existingRows] = await Promise.all([
      sbSelect<{ id: number; admission_no: string; name: string }>("students", {
        select: "id,admission_no,name",
        filters: [["class_id", `eq.${Number(selectedClassId)}`]],
        order: "admission_no.asc,name.asc",
      }),
      sbSelect<{ student_id: number; status: "Present" | "Absent" }>(
        "attendance",
        {
          select: "student_id,status",
          filters: [["attendance_date", `eq.${selectedDate}`]],
        }
      ),
    ]);

    const statusMap = new Map(
      existingRows.map((r) => [r.student_id, r.status])
    );
    markStudents = classStudents.map((st) => {
      const existing = statusMap.get(st.id) || null;
      if (existing !== null) hasExistingRecords = true;
      return {
        id: st.id,
        admission_no: st.admission_no,
        name: st.name,
        existing_status: existing,
      };
    });
  }

  const logFilters: FilterPair[] = [];
  if (viewDate) {
    logFilters.push(["attendance_date", `eq.${viewDate}`]);
  }
  const rawLogs = await sbSelect<AttendanceLogRow>("attendance", {
    select:
      "id,attendance_date,status,students!inner(admission_no,name,class_id,classes(class_name,section))",
    filters: logFilters,
    order: "attendance_date.desc,id.desc",
  });

  const attendanceLogs = rawLogs
    .filter(
      (row) =>
        !viewClassId ||
        !/^\d+$/.test(viewClassId) ||
        String(row.students?.class_id) === viewClassId
    )
    .map((row) => ({
      id: row.id,
      attendance_date: row.attendance_date,
      status: row.status,
      admission_no: row.students?.admission_no || "",
      name: row.students?.name || "",
      class_name: row.students?.classes?.class_name || "",
      section: row.students?.classes?.section || "",
    }))
    .sort((a, b) =>
      `${a.attendance_date}-${a.class_name}-${a.name}`.localeCompare(
        `${b.attendance_date}-${b.class_name}-${b.name}`
      )
    );

  const presentCount = attendanceLogs.filter(
    (r) => r.status === "Present"
  ).length;
  const absentCount = attendanceLogs.filter(
    (r) => r.status === "Absent"
  ).length;

  async function saveAttendanceAction(formData: FormData) {
    "use server";
    await requireAdminSession();

    const classId = String(formData.get("class_id") || "").trim();
    const attendanceDate = String(formData.get("attendance_date") || "").trim();

    if (!/^\d+$/.test(classId) || !attendanceDate) {
      redirect("/attendance");
    }

    const classStudents = await sbSelect<{ id: number }>("students", {
      select: "id",
      filters: [["class_id", `eq.${Number(classId)}`]],
    });

    const upsertRows: Array<{
      student_id: number;
      attendance_date: string;
      status: "Present" | "Absent";
    }> = [];

    for (const st of classStudents) {
      const status = String(formData.get(`status_${st.id}`) || "");
      if (status === "Present" || status === "Absent") {
        upsertRows.push({
          student_id: st.id,
          attendance_date: attendanceDate,
          status,
        });
      }
    }

    if (upsertRows.length > 0) {
      await sbUpsert("attendance", upsertRows, "student_id,attendance_date");
    }

    revalidatePath("/attendance");
    revalidatePath("/dashboard");
    redirect(
      `/attendance?class_id=${classId}&attendance_date=${encodeURIComponent(
        attendanceDate
      )}&view_class_id=${classId}&view_date=${encodeURIComponent(
        attendanceDate
      )}&msg=${encodeURIComponent(
        `Attendance saved for ${upsertRows.length} student(s) on ${attendanceDate}.`
      )}`
    );
  }

  return (
    <ErpShell
      username={session.username}
      heading="Attendance Management"
      subheading="Mark daily attendance by class and review attendance history"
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

      <div className="erp-card p-4 mb-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 className="h6 fw-bold mb-0">Mark or Update Daily Attendance</h2>
          {hasExistingRecords ? (
            <span className="badge bg-info-subtle text-info-emphasis">
              <i className="bi bi-arrow-repeat me-1" aria-hidden="true" />
              Updating existing records for {selectedDate}
            </span>
          ) : (
            markStudents.length > 0 && (
              <span className="badge bg-secondary-subtle text-secondary-emphasis">
                New attendance sheet for {selectedDate}
              </span>
            )
          )}
        </div>

        <form
          method="get"
          action="/attendance"
          className="row g-3 align-items-end mb-4"
        >
          <div className="col-12 col-md-5">
            <label htmlFor="mark-class" className="form-label small">
              Select Class
            </label>
            <select
              id="mark-class"
              name="class_id"
              className="form-select"
              defaultValue={selectedClassId}
              required
            >
              {classes.map((cls) => (
                <option key={cls.id} value={String(cls.id)}>
                  {cls.class_name} - Section {cls.section}
                </option>
              ))}
            </select>
          </div>
          <div className="col-12 col-md-4">
            <label htmlFor="mark-date" className="form-label small">
              Attendance Date
            </label>
            <input
              type="date"
              id="mark-date"
              name="attendance_date"
              className="form-control"
              defaultValue={selectedDate}
              required
            />
          </div>
          <div className="col-12 col-md-3">
            <button type="submit" className="btn btn-dark w-100">
              <i className="bi bi-list-check me-1" aria-hidden="true" />
              Load Students
            </button>
          </div>
        </form>

        {markStudents.length > 0 ? (
          <AttendanceSheet
            key={`${selectedClassId}-${selectedDate}`}
            classId={selectedClassId}
            attendanceDate={selectedDate}
            students={markStudents}
            saveAction={saveAttendanceAction}
          />
        ) : (
          <div className="alert alert-info mb-0">
            No students found in the selected class. Add students to this class
            first.
          </div>
        )}
      </div>

      <div className="erp-card p-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 className="h6 fw-bold mb-0">View Attendance Records</h2>
          <div className="d-flex gap-2">
            <span className="badge bg-success-subtle text-success-emphasis px-3 py-2">
              Present: {presentCount}
            </span>
            <span className="badge bg-danger-subtle text-danger-emphasis px-3 py-2">
              Absent: {absentCount}
            </span>
          </div>
        </div>

        <search>
          <form
            method="get"
            action="/attendance"
            className="row g-2 align-items-end mb-3"
          >
            <input type="hidden" name="class_id" value={selectedClassId} />
            <input type="hidden" name="attendance_date" value={selectedDate} />

            <div className="col-12 col-md-4">
              <label htmlFor="view-date" className="form-label small">
                Filter by Date
              </label>
              <input
                type="date"
                id="view-date"
                name="view_date"
                className="form-control"
                defaultValue={viewDate}
              />
            </div>
            <div className="col-12 col-md-5">
              <label htmlFor="view-class" className="form-label small">
                Filter by Class
              </label>
              <select
                id="view-class"
                name="view_class_id"
                className="form-select"
                defaultValue={viewClassId}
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
              <button type="submit" className="btn btn-outline-dark flex-grow-1">
                Filter
              </button>
              <Link href="/attendance" className="btn btn-outline-secondary">
                Today
              </Link>
            </div>
          </form>
        </search>

        {attendanceLogs.length > 0 ? (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Admission No</th>
                  <th>Student Name</th>
                  <th>Class</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {attendanceLogs.map((row) => (
                  <tr key={row.id}>
                    <td>{row.attendance_date}</td>
                    <td>
                      <span className="badge bg-light text-dark border">
                        {row.admission_no}
                      </span>
                    </td>
                    <td className="fw-semibold">{row.name}</td>
                    <td>
                      {row.class_name} - {row.section}
                    </td>
                    <td>
                      {row.status === "Present" ? (
                        <span className="badge bg-success-subtle text-success-emphasis">
                          Present
                        </span>
                      ) : (
                        <span className="badge bg-danger-subtle text-danger-emphasis">
                          Absent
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
            No attendance entries recorded for the selected date and class.
          </p>
        )}
      </div>
    </ErpShell>
  );
}
