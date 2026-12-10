"use client";

import { useState } from "react";

export interface MarkStudentItem {
  id: number;
  admission_no: string;
  name: string;
  existing_status: "Present" | "Absent" | null;
}

interface AttendanceSheetProps {
  classId: string;
  attendanceDate: string;
  students: MarkStudentItem[];
  saveAction: (formData: FormData) => Promise<void>;
}

export default function AttendanceSheet({
  classId,
  attendanceDate,
  students,
  saveAction,
}: AttendanceSheetProps) {
  const [statuses, setStatuses] = useState<Record<number, "Present" | "Absent">>(
    () => {
      const initial: Record<number, "Present" | "Absent"> = {};
      for (const st of students) {
        initial[st.id] = st.existing_status || "Present";
      }
      return initial;
    }
  );

  const markAll = (value: "Present" | "Absent") => {
    const updated: Record<number, "Present" | "Absent"> = {};
    for (const st of students) {
      updated[st.id] = value;
    }
    setStatuses(updated);
  };

  return (
    <form action={saveAction}>
      <input type="hidden" name="class_id" value={classId} />
      <input type="hidden" name="attendance_date" value={attendanceDate} />

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <span className="small text-muted">
          Showing {students.length} student(s) in selected class
        </span>
        <div
          className="btn-group btn-group-sm"
          role="group"
          aria-label="Quick attendance actions"
        >
          <button
            type="button"
            className="btn btn-outline-success"
            onClick={() => markAll("Present")}
          >
            Mark All Present
          </button>
          <button
            type="button"
            className="btn btn-outline-danger"
            onClick={() => markAll("Absent")}
          >
            Mark All Absent
          </button>
        </div>
      </div>

      <div className="table-responsive">
        <table className="table table-hover align-middle mb-3">
          <thead>
            <tr>
              <th>Admission No</th>
              <th>Student Name</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {students.map((student) => {
              const current = statuses[student.id] || "Present";
              return (
                <tr key={student.id}>
                  <td>
                    <span className="badge bg-light text-dark border">
                      {student.admission_no}
                    </span>
                  </td>
                  <td className="fw-semibold">{student.name}</td>
                  <td>
                    <div className="d-flex gap-4">
                      <div className="form-check">
                        <input
                          className="form-check-input"
                          type="radio"
                          name={`status_${student.id}`}
                          id={`present_${student.id}`}
                          value="Present"
                          checked={current === "Present"}
                          onChange={() =>
                            setStatuses((prev) => ({
                              ...prev,
                              [student.id]: "Present",
                            }))
                          }
                        />
                        <label
                          className="form-check-label text-success fw-semibold"
                          htmlFor={`present_${student.id}`}
                        >
                          Present
                        </label>
                      </div>
                      <div className="form-check">
                        <input
                          className="form-check-input"
                          type="radio"
                          name={`status_${student.id}`}
                          id={`absent_${student.id}`}
                          value="Absent"
                          checked={current === "Absent"}
                          onChange={() =>
                            setStatuses((prev) => ({
                              ...prev,
                              [student.id]: "Absent",
                            }))
                          }
                        />
                        <label
                          className="form-check-label text-danger fw-semibold"
                          htmlFor={`absent_${student.id}`}
                        >
                          Absent
                        </label>
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="d-flex justify-content-end">
        <button type="submit" className="btn btn-primary">
          <i className="bi bi-check2-circle me-1" aria-hidden="true" />
          Save Attendance
        </button>
      </div>
    </form>
  );
}
