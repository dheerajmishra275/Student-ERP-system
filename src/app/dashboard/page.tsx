import Link from "next/link";
import ErpShell from "@/components/ErpShell";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import { sbCount, sbSelect } from "@/lib/supabase";
import { todayIsoDate } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface RecentStudentRow {
  id: number;
  admission_no: string;
  name: string;
  phone: string;
  section: string;
  classes: { class_name: string } | null;
}

export default async function DashboardPage() {
  const session = await requireAdminSession();
  const today = todayIsoDate();

  const [
    totalStudents,
    totalTeachers,
    totalClasses,
    presentToday,
    absentToday,
    pendingFeesCount,
    recentStudents,
  ] = await Promise.all([
    sbCount("students"),
    sbCount("teachers"),
    sbCount("classes"),
    sbCount("attendance", [
      ["attendance_date", `eq.${today}`],
      ["status", "eq.Present"],
    ]),
    sbCount("attendance", [
      ["attendance_date", `eq.${today}`],
      ["status", "eq.Absent"],
    ]),
    sbCount("fees", [["due_amount", "gt.0"]]),
    sbSelect<RecentStudentRow>("students", {
      select: "id,admission_no,name,phone,section,classes(class_name)",
      order: "id.desc",
      limit: 5,
    }),
  ]);

  return (
    <ErpShell
      username={session.username}
      heading="Dashboard"
      subheading={`Overview of school records (${today})`}
      logoutAction={logoutAction}
    >
      <div className="row g-3 mb-4">
        <div className="col-12 col-sm-6 col-xl-3">
          <div className="erp-card stat-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <p className="text-muted small fw-semibold mb-1">Total Students</p>
                <h2 className="h2 fw-bold mb-0">{totalStudents}</h2>
                <small className="text-muted">Registered learners</small>
              </div>
              <div className="stat-icon bg-primary-subtle text-primary">
                <i className="bi bi-people-fill" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-xl-3">
          <div className="erp-card stat-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <p className="text-muted small fw-semibold mb-1">Total Teachers</p>
                <h2 className="h2 fw-bold mb-0">{totalTeachers}</h2>
                <small className="text-muted">Active faculty</small>
              </div>
              <div className="stat-icon bg-info-subtle text-info">
                <i className="bi bi-person-badge-fill" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-xl-3">
          <div className="erp-card stat-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <p className="text-muted small fw-semibold mb-1">Total Classes</p>
                <h2 className="h2 fw-bold mb-0">{totalClasses}</h2>
                <small className="text-muted">Classes &amp; sections</small>
              </div>
              <div className="stat-icon bg-warning-subtle text-warning">
                <i className="bi bi-building" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-xl-3">
          <div className="erp-card stat-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <p className="text-muted small fw-semibold mb-1">Present Today</p>
                <h2 className="h2 fw-bold mb-0">{presentToday}</h2>
                <small className="text-muted">{absentToday} absent today</small>
              </div>
              <div className="stat-icon bg-success-subtle text-success">
                <i className="bi bi-calendar2-check-fill" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-12 col-lg-5">
          <section
            className="erp-card p-3 h-100"
            aria-labelledby="quick-nav-heading"
          >
            <h2 id="quick-nav-heading" className="h6 fw-bold mb-3">
              Quick Navigation
            </h2>
            <div className="row g-2">
              <div className="col-6">
                <Link href="/students/add" className="quick-link-tile">
                  <i
                    className="bi bi-person-plus-fill fs-5 text-primary"
                    aria-hidden="true"
                  />
                  <span className="fw-semibold small">Add Student</span>
                </Link>
              </div>
              <div className="col-6">
                <Link href="/teachers/add" className="quick-link-tile">
                  <i
                    className="bi bi-person-vcard-fill fs-5 text-info"
                    aria-hidden="true"
                  />
                  <span className="fw-semibold small">Add Teacher</span>
                </Link>
              </div>
              <div className="col-6">
                <Link href="/classes" className="quick-link-tile">
                  <i
                    className="bi bi-diagram-3-fill fs-5 text-warning"
                    aria-hidden="true"
                  />
                  <span className="fw-semibold small">Manage Classes</span>
                </Link>
              </div>
              <div className="col-6">
                <Link href="/attendance" className="quick-link-tile">
                  <i
                    className="bi bi-check2-square fs-5 text-success"
                    aria-hidden="true"
                  />
                  <span className="fw-semibold small">Mark Attendance</span>
                </Link>
              </div>
              <div className="col-6">
                <Link href="/fees" className="quick-link-tile">
                  <i
                    className="bi bi-wallet2 fs-5 text-danger"
                    aria-hidden="true"
                  />
                  <span className="fw-semibold small">
                    Fee Records ({pendingFeesCount} due)
                  </span>
                </Link>
              </div>
              <div className="col-6">
                <Link href="/exams" className="quick-link-tile">
                  <i
                    className="bi bi-journal-check fs-5 text-primary"
                    aria-hidden="true"
                  />
                  <span className="fw-semibold small">Exam Marks</span>
                </Link>
              </div>
            </div>
          </section>
        </div>

        <div className="col-12 col-lg-7">
          <section
            className="erp-card p-3 h-100"
            aria-labelledby="recent-students-heading"
          >
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 id="recent-students-heading" className="h6 fw-bold mb-0">
                Recent Student Registrations
              </h2>
              <Link href="/students" className="btn btn-sm btn-outline-primary">
                View All
              </Link>
            </div>

            {recentStudents.length > 0 ? (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Admission No</th>
                      <th>Student Name</th>
                      <th>Class</th>
                      <th>Phone</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentStudents.map((student) => (
                      <tr key={student.id}>
                        <td>
                          <span className="badge bg-light text-dark border">
                            {student.admission_no}
                          </span>
                        </td>
                        <td className="fw-semibold">{student.name}</td>
                        <td>
                          {student.classes?.class_name} - {student.section}
                        </td>
                        <td>{student.phone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted mb-0">
                No students registered yet. Add your first student to get started.
              </p>
            )}
          </section>
        </div>
      </div>
    </ErpShell>
  );
}
