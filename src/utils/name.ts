/** "Dr." in any of the ways people type it: "Dr. ", "Dr.", "dr ", "DR." (not the start of "Drishti"). */
const DR_TITLE = /^dr(?:\.\s*|\s+)/i;

/** The name without a leading "Dr." title. */
export const bareName = (name: string): string => name.trim().replace(DR_TITLE, '').trim();

/**
 * A doctor's name as patients should see it: "dr.ram  kumar" → "Dr. Ram Kumar".
 * Fixes the title's spacing and each word's first letter; leaves the rest as typed ("McKenzie" stays).
 * A name typed without a title keeps none, since not every practitioner is a "Dr.".
 */
export function tidyDoctorName(name: string): string {
  const titled = DR_TITLE.test(name.trim());
  const words = bareName(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  const rest = words.join(' ');
  return titled && rest ? `Dr. ${rest}` : rest;
}
