export const COUNCILS = [
  'Telangana State Medical Council',
  'Andhra Pradesh Medical Council',
  'Karnataka Medical Council',
  'Tamil Nadu Medical Council',
  'Maharashtra Medical Council',
  'Delhi Medical Council',
  'National Medical Commission',
];

export const SPECIALIZATIONS = [
  'Cardiology', 'General Medicine', 'Endocrinology', 'Neurology', 'Nephrology', 'Pulmonology',
  'Gastroenterology', 'Dermatology', 'Paediatrics', 'Psychiatry', 'Orthopaedics',
];

/** Sub-specializations offered for each primary specialization (the server accepts any 2–80 character text). */
const SUB_BY_SPECIALTY: Record<string, string[]> = {
  cardiology: ['Interventional Cardiology', 'Electrophysiology', 'Heart Failure', 'Preventive Cardiology', 'Paediatric Cardiology'],
  'general medicine': ['Internal Medicine', 'Infectious Diseases', 'Geriatric Medicine', 'Critical Care'],
  endocrinology: ['Diabetology', 'Thyroid Disorders', 'Paediatric Endocrinology', 'Reproductive Endocrinology'],
  neurology: ['Stroke', 'Epilepsy', 'Movement Disorders', 'Neuromuscular Disorders', 'Paediatric Neurology'],
  nephrology: ['Dialysis', 'Kidney Transplant', 'Paediatric Nephrology'],
  pulmonology: ['Interventional Pulmonology', 'Sleep Medicine', 'Critical Care', 'Allergy & Asthma'],
  gastroenterology: ['Hepatology', 'Therapeutic Endoscopy', 'Inflammatory Bowel Disease', 'Paediatric Gastroenterology'],
  dermatology: ['Cosmetic Dermatology', 'Trichology', 'Paediatric Dermatology', 'Dermatosurgery'],
  paediatrics: ['Neonatology', 'Paediatric Cardiology', 'Paediatric Neurology', 'Developmental Paediatrics'],
  psychiatry: ['Child & Adolescent Psychiatry', 'Addiction Psychiatry', 'Geriatric Psychiatry'],
  orthopaedics: ['Joint Replacement', 'Spine Surgery', 'Sports Medicine', 'Paediatric Orthopaedics'],
};

/**
 * The sub-specialization picker's options for a specialization: its own list and 'None'. A value
 * already saved stays selectable, so opening the form never drops it. An unknown specialization
 * offers only 'None' rather than another field's sub-specialties.
 */
export function subSpecializationsFor(specialization: string | undefined, current?: string): string[] {
  const list = SUB_BY_SPECIALTY[(specialization ?? '').trim().toLowerCase()] ?? [];
  const keep = current && current !== 'None' && !list.includes(current) ? [current] : [];
  return [...list, ...keep, 'None'];
}

/** "1 year", "14 years": the picker's own wording. 0 (not declared yet) is blank, so the doctor must choose. */
export const experienceLabel = (years: number) => (years > 0 ? `${years} ${years === 1 ? 'year' : 'years'}` : '');

export const EXPERIENCE_OPTIONS = Array.from({ length: 45 }, (_, i) => `${i + 1} ${i ? 'years' : 'year'}`);

export const LANGUAGES = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Marathi', 'Malayalam'];

export const ACCOUNT_TYPES = ['Savings', 'Current'];

export const APP_LANGUAGES = ['English', 'हिन्दी', 'తెలుగు', 'தமிழ்'];
