export function isValidPhone(phone: string): boolean {
  const trimmed = (phone || "").trim();
  const digits = trimmed.replace(/\D/g, "");
  return (
    digits.length >= 7 &&
    digits.length <= 15 &&
    /^[0-9+\-\s()]+$/.test(trimmed)
  );
}

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((email || "").trim());
}

export function parseNonNegativeFloat(raw: FormDataEntryValue | null): number | null {
  if (raw === null) return null;
  const val = Number(String(raw).trim());
  if (!Number.isFinite(val)) return null;
  return val;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}
