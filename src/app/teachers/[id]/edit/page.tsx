import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import ErpShell from "@/components/ErpShell";
import TeacherForm, {
  TeacherFormState,
  TeacherFormValues,
} from "@/components/TeacherForm";
import { logoutAction } from "@/lib/actions";
import { requireAdminSession } from "@/lib/auth";
import { sbSelect, sbUpdate, SupabaseUniqueError } from "@/lib/supabase";
import { isValidEmail, isValidPhone } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function EditTeacherPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdminSession();
  const { id } = await params;

  if (!/^\d+$/.test(id)) {
    redirect("/teachers");
  }
  const teacherRecordId = Number(id);

  const rows = await sbSelect<TeacherFormValues & { id: number }>("teachers", {
    filters: [["id", `eq.${teacherRecordId}`]],
    limit: 1,
  });
  if (rows.length === 0) {
    redirect("/teachers");
  }
  const existing = rows[0];

  async function updateTeacherAction(
    _prevState: TeacherFormState,
    formData: FormData
  ): Promise<TeacherFormState> {
    "use server";
    await requireAdminSession();

    const values = {
      teacher_id: String(formData.get("teacher_id") || "").trim(),
      name: String(formData.get("name") || "").trim(),
      gender: String(formData.get("gender") || "").trim(),
      subject: String(formData.get("subject") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      qualification: String(formData.get("qualification") || "").trim(),
    };

    const errors: string[] = [];
    if (!values.teacher_id) errors.push("Teacher ID is required.");
    if (!values.name) errors.push("Teacher Name is required.");
    if (!["Male", "Female", "Other"].includes(values.gender)) {
      errors.push("Please select a valid gender.");
    }
    if (!values.subject) errors.push("Subject is required.");
    if (!values.phone || !isValidPhone(values.phone)) {
      errors.push("Phone Number must contain 7 to 15 valid digits.");
    }
    if (!values.email || !isValidEmail(values.email)) {
      errors.push("Please enter a valid Email Address.");
    }
    if (!values.qualification) errors.push("Qualification is required.");

    if (errors.length > 0) {
      return { errors, values };
    }

    try {
      await sbUpdate("teachers", [["id", `eq.${teacherRecordId}`]], values);
    } catch (err) {
      if (err instanceof SupabaseUniqueError) {
        return {
          errors: ["Teacher ID already belongs to another teacher."],
          values,
        };
      }
      throw err;
    }

    revalidatePath("/teachers");
    revalidatePath("/dashboard");
    redirect(
      `/teachers?msg=${encodeURIComponent(`Teacher '${values.name}' updated successfully.`)}`
    );
  }

  return (
    <ErpShell
      username={session.username}
      heading="Edit Teacher"
      subheading="Update faculty details and teaching subject"
      logoutAction={logoutAction}
    >
      <TeacherForm
        mode="edit"
        initialValues={existing}
        submitAction={updateTeacherAction}
      />
    </ErpShell>
  );
}
