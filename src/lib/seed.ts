import { hashPassword } from "./auth";
import { sbInsert, sbSelect, SupabaseTableMissingError } from "./supabase";
import { todayIsoDate } from "./validation";

let seededInMemory = false;

/**
 * Verify Supabase tables exist and seed demo admin + sample school data if empty.
 */
export async function ensureSeeded(): Promise<boolean> {
  if (seededInMemory) return true;

  try {
    const admins = await sbSelect<{ id: number }>("admins", {
      select: "id",
      limit: 1,
    });
    if (admins.length > 0) {
      seededInMemory = true;
      return true;
    }

    await sbInsert("admins", {
      username: "admin",
      password_hash: hashPassword("admin123"),
    });

    const insertedClasses = await sbInsert<{
      id: number;
      class_name: string;
      section: string;
    }>("classes", [
      { class_name: "Class 6", section: "A" },
      { class_name: "Class 7", section: "A" },
      { class_name: "Class 8", section: "A" },
      { class_name: "Class 9", section: "B" },
      { class_name: "Class 10", section: "A" },
    ]);

    const classMap = new Map(
      insertedClasses.map((c) => [`${c.class_name}-${c.section}`, c.id])
    );

    await sbInsert("teachers", [
      {
        teacher_id: "TCH-101",
        name: "Rajesh Sharma",
        gender: "Male",
        subject: "Mathematics",
        phone: "9876501001",
        email: "rajesh.sharma@school.edu",
        qualification: "M.Sc. Mathematics, B.Ed.",
      },
      {
        teacher_id: "TCH-102",
        name: "Priya Nair",
        gender: "Female",
        subject: "Science",
        phone: "9876501002",
        email: "priya.nair@school.edu",
        qualification: "M.Sc. Physics, B.Ed.",
      },
      {
        teacher_id: "TCH-103",
        name: "Ananya Verma",
        gender: "Female",
        subject: "English",
        phone: "9876501003",
        email: "ananya.verma@school.edu",
        qualification: "M.A. English, B.Ed.",
      },
      {
        teacher_id: "TCH-104",
        name: "Vikram Patel",
        gender: "Male",
        subject: "Computer Science",
        phone: "9876501004",
        email: "vikram.patel@school.edu",
        qualification: "MCA, B.Ed.",
      },
      {
        teacher_id: "TCH-105",
        name: "Meena Kulkarni",
        gender: "Female",
        subject: "Social Studies",
        phone: "9876501005",
        email: "meena.kulkarni@school.edu",
        qualification: "M.A. History, B.Ed.",
      },
    ]);

    const insertedStudents = await sbInsert<{ id: number }>("students", [
      {
        admission_no: "ADM-2026-001",
        name: "Aarav Mehta",
        father_name: "Suresh Mehta",
        gender: "Male",
        dob: "2014-04-12",
        phone: "9811122331",
        address: "12 Green Park, Delhi",
        class_id: classMap.get("Class 6-A"),
        section: "A",
      },
      {
        admission_no: "ADM-2026-002",
        name: "Diya Singh",
        father_name: "Rakesh Singh",
        gender: "Female",
        dob: "2014-08-23",
        phone: "9811122332",
        address: "45 Model Town, Jaipur",
        class_id: classMap.get("Class 6-A"),
        section: "A",
      },
      {
        admission_no: "ADM-2026-003",
        name: "Kabir Joshi",
        father_name: "Mahesh Joshi",
        gender: "Male",
        dob: "2013-02-19",
        phone: "9811122333",
        address: "78 Civil Lines, Pune",
        class_id: classMap.get("Class 7-A"),
        section: "A",
      },
      {
        admission_no: "ADM-2026-004",
        name: "Ishita Rao",
        father_name: "Prakash Rao",
        gender: "Female",
        dob: "2012-11-05",
        phone: "9811122334",
        address: "22 Indiranagar, Bengaluru",
        class_id: classMap.get("Class 8-A"),
        section: "A",
      },
      {
        admission_no: "ADM-2026-005",
        name: "Rohan Das",
        father_name: "Subhash Das",
        gender: "Male",
        dob: "2011-06-30",
        phone: "9811122335",
        address: "9 Salt Lake, Kolkata",
        class_id: classMap.get("Class 9-B"),
        section: "B",
      },
      {
        admission_no: "ADM-2026-006",
        name: "Sneha Iyer",
        father_name: "Venkat Iyer",
        gender: "Female",
        dob: "2011-09-14",
        phone: "9811122336",
        address: "14 Adyar, Chennai",
        class_id: classMap.get("Class 9-B"),
        section: "B",
      },
      {
        admission_no: "ADM-2026-007",
        name: "Arjun Kapoor",
        father_name: "Deepak Kapoor",
        gender: "Male",
        dob: "2010-01-25",
        phone: "9811122337",
        address: "31 Sector 17, Chandigarh",
        class_id: classMap.get("Class 10-A"),
        section: "A",
      },
      {
        admission_no: "ADM-2026-008",
        name: "Neha Gupta",
        father_name: "Anil Gupta",
        gender: "Female",
        dob: "2010-07-18",
        phone: "9811122338",
        address: "56 Gomti Nagar, Lucknow",
        class_id: classMap.get("Class 10-A"),
        section: "A",
      },
    ]);

    const ids = insertedStudents.map((s) => s.id);
    const today = todayIsoDate();

    await sbInsert(
      "attendance",
      ids.map((sid, idx) => ({
        student_id: sid,
        attendance_date: today,
        status: idx === 4 ? "Absent" : "Present",
      }))
    );

    await sbInsert("fees", [
      {
        student_id: ids[0],
        total_fee: 15000,
        paid_amount: 15000,
        due_amount: 0,
        payment_date: today,
        status: "Paid",
      },
      {
        student_id: ids[1],
        total_fee: 15000,
        paid_amount: 10000,
        due_amount: 5000,
        payment_date: today,
        status: "Partial",
      },
      {
        student_id: ids[2],
        total_fee: 16000,
        paid_amount: 16000,
        due_amount: 0,
        payment_date: today,
        status: "Paid",
      },
      {
        student_id: ids[3],
        total_fee: 18000,
        paid_amount: 0,
        due_amount: 18000,
        payment_date: today,
        status: "Pending",
      },
      {
        student_id: ids[6],
        total_fee: 20000,
        paid_amount: 12000,
        due_amount: 8000,
        payment_date: today,
        status: "Partial",
      },
    ]);

    await sbInsert("exams", [
      {
        student_id: ids[0],
        exam_name: "Mid-Term 2026",
        subject: "Mathematics",
        max_marks: 100,
        obtained_marks: 85,
      },
      {
        student_id: ids[0],
        exam_name: "Mid-Term 2026",
        subject: "English",
        max_marks: 100,
        obtained_marks: 78,
      },
      {
        student_id: ids[0],
        exam_name: "Mid-Term 2026",
        subject: "Science",
        max_marks: 100,
        obtained_marks: 90,
      },
      {
        student_id: ids[6],
        exam_name: "Mid-Term 2026",
        subject: "Mathematics",
        max_marks: 100,
        obtained_marks: 92,
      },
      {
        student_id: ids[6],
        exam_name: "Mid-Term 2026",
        subject: "English",
        max_marks: 100,
        obtained_marks: 84,
      },
      {
        student_id: ids[6],
        exam_name: "Mid-Term 2026",
        subject: "Science",
        max_marks: 100,
        obtained_marks: 88,
      },
      {
        student_id: ids[7],
        exam_name: "Mid-Term 2026",
        subject: "Mathematics",
        max_marks: 100,
        obtained_marks: 76,
      },
      {
        student_id: ids[7],
        exam_name: "Mid-Term 2026",
        subject: "Science",
        max_marks: 100,
        obtained_marks: 82,
      },
    ]);

    seededInMemory = true;
    return true;
  } catch (err) {
    if (err instanceof SupabaseTableMissingError) {
      return false;
    }
    throw err;
  }
}
