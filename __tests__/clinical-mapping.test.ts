/**
 * Clinical safety in the live mapping: lab flags are never shown as normal by default,
 * a prescription keeps its catalogue code and composition through a draft round-trip,
 * and the composer applies the Telemedicine Practice Guidelines lists.
 */
import { saltsOf, toPrescribed, tpgBlock, tpgLabel } from '../src/domain/medicines';
import { draftBody } from '../src/services/live/prescriptions';
import { flagOf, toPrescription, type ApiPrescription } from '../src/services/live/sync-records';
import type { CatalogMedicine } from '../src/types';

describe('lab result flags', () => {
  it('maps each server flag to itself, and an unknown one to unknown (never normal)', () => {
    expect(['normal', 'borderline', 'high', 'low', 'critical'].map(flagOf)).toEqual(['normal', 'borderline', 'high', 'low', 'critical']);
    expect(flagOf('panic')).toBe('unknown');
    expect(flagOf('')).toBe('unknown');
  });
});

describe('prescription draft round-trip', () => {
  const server: ApiPrescription = {
    code: 'KDC-RX-2026-AAAA0000',
    status: 'draft',
    active: false,
    appointmentCode: 'KDC-AP-1',
    mode: 'video',
    patient: { memberId: 7, name: 'Arjun' },
    diagnosis: ['Pharyngitis'],
    items: [{ medicineCode: 'KDC-MD-000001', name: 'Novamox 500', strength: '500 mg', generic: 'Amoxicillin', dosage: '1 capsule', frequency: 'Twice daily', duration: '5 days', food: null, instructions: null, allergyOverride: null }],
    advice: [],
    investigations: [],
    followUp: { required: false, date: null, mode: null, note: null },
    issuedAt: null,
  };

  it('keeps the catalogue code and composition, so the allergy check still sees the salt after a restart', () => {
    const rx = toPrescription(server);
    expect(rx.medicines[0]).toMatchObject({ medicineCode: 'KDC-MD-000001', generic: 'Amoxicillin' });
    expect(saltsOf(rx.medicines[0])).toEqual(['Amoxicillin']);
    // Sent back as it came, not as the brand name.
    expect(draftBody(rx).items[0]).toMatchObject({ medicineCode: 'KDC-MD-000001', generic: 'Amoxicillin', name: 'Novamox 500' });
  });

  it('a medicine picked from the live search carries its code and salts', () => {
    const m: CatalogMedicine = { id: 'KDC-MD-000002', code: 'KDC-MD-000002', name: 'Augmentin 625', strength: '625 mg', salts: ['Amoxicillin', 'Clavulanic acid'], dosage: '1 tablet', frequency: 'Twice daily', duration: '5 days', food: 'After food', instructions: '' };
    expect(toPrescribed(m)).toMatchObject({ medicineCode: 'KDC-MD-000002', generic: 'Amoxicillin + Clavulanic acid' });
  });
});

describe('Telemedicine Practice Guidelines in the composer', () => {
  const first = (mode: 'video' | 'audio' | 'clinic') => ({ mode, isFollowUp: false });
  it('blocks Schedule X / NDPS everywhere, List B outside follow-ups and List A on a first audio consult', () => {
    expect(tpgBlock({ tpgList: 'prohibited' }, first('clinic'))).toMatch(/Schedule X/);
    expect(tpgBlock({ tpgList: 'prohibited' })).toMatch(/Schedule X/);
    expect(tpgBlock({ tpgList: 'B' }, first('video'))).toMatch(/follow-up/);
    expect(tpgBlock({ tpgList: 'B' }, { mode: 'audio', isFollowUp: true })).toBeNull();
    expect(tpgBlock({ tpgList: 'A' }, first('audio'))).toMatch(/video/);
    expect(tpgBlock({ tpgList: 'A' }, first('video'))).toBeNull();
    expect(tpgBlock({ tpgList: 'O' }, first('audio'))).toBeNull();
    expect(tpgBlock({ tpgList: 'B' }, first('clinic'))).toBeNull();
  });
  it('labels the row with its schedule and list', () => {
    expect(tpgLabel({ schedule: 'H1', tpgList: 'B' })).toBe('Sch H1 · List B');
    expect(tpgLabel({ schedule: 'otc', tpgList: 'O' })).toBe('OTC · List O');
    expect(tpgLabel({})).toBeNull();
  });
});
