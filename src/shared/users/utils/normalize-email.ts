//Normalizes an email address for account uniqueness.

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}
