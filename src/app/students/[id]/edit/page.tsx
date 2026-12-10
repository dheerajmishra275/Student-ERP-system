import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import ErpShell from "@/components/ErpShell";
import StudentForm, {
  StudentFormState,
  StudentFormValues,
} from "@/components/StudentForm";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import { sbSelect, sbUpdate, SupabaseUniqueError } from "@/lib/supabase";
import { isValidPhone } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface ClassOption {
  id: number;
  class_name: string;
  section: string;
}

export default async function EditStudentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdminSession();
  const { id } = await params;

  if (!/^\d+$/.test(id)) {
    redirect("/students");
  }
  const studentId = Number(id);

  const [rows, classes] = await Promise.all([
    sbSelect<StudentFormValues & { id: number }>("students", {
      filters: [["id", `eq.${studentId}`]],
      limit: 1,
    }),
    sbSelect<ClassOption>("classes", {
      select: "id,class_name,section",
      order: "class_name.asc,section.asc",
    }),
  ]);

  if (rows.length === 0) {
    redirect("/students");
  }
  const existing = rows[0];

  async function updateStudentAction(
    _prevState: StudentFormState,
    formData: FormData
  ): Promise<StudentFormState> {
    "use server";
    await requireAdminSession();

    const values = {
      admission_no: String(formData.get("admission_no") || "").trim(),
      name: String(formData.get("name") || "").trim(),
      father_name: String(formData.get("father_name") || "").trim(),
      gender: String(formData.get("gender") || "").trim(),
      dob: String(formData.get("dob") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      address: String(formData.get("address") || "").trim(),
      class_id: String(formData.get("class_id") || "").trim(),
      section: String(formData.get("section") || "").trim(),
    };

    const errors: string[] = [];
    if (!values.admission_no) errors.push("Admission Number is required.");
    if (!values.name) errors.push("Student Name is required.");
    if (!values.father_name) errors.push("Father's Name is required.");
    if (!["Male", "Female", "Other"].includes(values.gender)) {
      errors.push("Please select a valid gender.");
    }
    if (!values.dob) errors.push("Date of Birth is required.");
    if (!values.phone || !isValidPhone(values.phone)) {
      errors.push("Phone Number must contain 7 to 15 valid digits.");
    }
    if (!values.address) errors.push("Address is required.");
    if (!/^\d+$/.test(values.class_id)) {
      errors.push("Please assign the student to a valid class.");
    }
    if (!values.section) errors.push("Section is required.");

    if (errors.length > 0) {
      return { errors, values };
    }

    try {
      await sbUpdate("students", [["id", `eq.${studentId}`]], {
        admission_no: values.admission_no,
        name: values.name,
        father_name: values.father_name,
        gender: values.gender,
        dob: values.dob,
        phone: values.phone,
        address: values.address,
        class_id: Number(values.class_id),
        section: values.section,
      });
    } catch (err) {
      if (err instanceof SupabaseUniqueError) {
        return {
          errors: [
            "Admission Number already belongs to another student.",
          ],
          values,
        };
      }
      throw err;
    }

    revalidatePath("/students");
    revalidatePath("/dashboard");
    redirect(
      `/students?msg=${encodeURIComponent(`Student '${values.name}' updated successfully.`)}`
    );
  }

  return (
    <ErpShell
      username={session.username}
      heading="Edit Student"
      subheading="Update student details and class assignment"
      logoutAction={logoutAction}
    >
      <StudentForm
        mode="edit"
        classes={classes}
        initialValues={existing}
        submitAction={updateStudentAction}
      />
    </ErpShell>
  );
}
