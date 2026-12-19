import { Btn, Div, P, Span } from '../components/primitives/index'
import React from 'react'
import {
  Plus,
  Trash2,
  Pencil,
  Send,
  Check,
  Clock,
  Share2,
  ChevronRight,
  CalendarClock,
  Stethoscope,
  AlertTriangle,
  Sparkles,
  FileX2,
} from '../components/primitives/icons'
import { Screen } from '../components/ui/Screen'
import { ScreenHeader } from '../components/ui/Nav'
import { Button, IconButton, StickyBar } from '../components/ui/Button'
import { Field, SearchInput, SelectField, TextArea, Toggle } from '../components/ui/Inputs'
import { Card, Divider, MetaChip, SectionHeader, StatusBadge, KeyValue } from '../components/ui/Display'
import { Banner, LoadingState, Modal, ModalSheet, StateBlock } from '../components/ui/Feedback'
import { Logo, EcgLine } from '../components/ui/Logo'
import { MODE, PatientAvatar, PatientMeta, DoctorAvatar } from '../components/doctor/index'
import { rupee } from '../mock-data/mock'
import { useNav } from '../navigation/navigation'
import { Share } from 'react-native'
import { useHardwareBack } from '../hooks/useHardwareBack'
import { z } from 'zod'
import { useController } from 'react-hook-form'
import { MedicineSheet } from '../components/doctor/MedicineSheet'
import { FieldError, FormInput, useZodForm } from '../components/ui/Form'
import { unresolvedForMedicine } from '../domain/allergy'
import { resolveRecentChip, searchMedicines, tpgBlock, tpgLabel, useMedicineSearch } from '../domain/medicines'
import { useAppointments } from '../store/appointments'
import { useConsultation } from '../store/consultation'
import { useCurrentRxKey } from '../store/context'
import { useDoctor } from '../store/doctor'
import { ensureRxDraft, roomFor, scheduleFollowUp, selectAppointment, selectRx, sendPrescription, withdrawPrescription, writePrescriptionFor } from '../store/flows'
import { canSendRx, hasIssuedRx, NOTHING_TO_SEND, usePrescriptions } from '../store/prescriptions'
import { useRecords } from '../store/records'
import { ageSex } from '../utils/name'
import { useSelection } from '../store/selection'
import { nextUpcoming } from '../store/selectors'
import { showToast } from '../store/toast'
import { injectFailure } from '../services'
import { LIVE } from '../services/config'
import { loadPrescription } from '../services/live/sync-records'
import { loadAppointment } from '../services/live/sync-schedule'
import { useEarnings } from '../store/earnings'
import type { CatalogMedicine, PrescribedMedicine } from '../types'
import { OFFERED_MODES } from '../types'
import { addDays, dateOptions, dayMonthLong, keyOfLabel, longDate, nowTime, TODAY_KEY } from '../utils/date'
import { followUpSchema, type FollowUpForm } from '../validation/schemas'

/** The draft in hand, kept alive across the consultation's screens. */
function useCurrentRx() {
  const nav = useNav()
  const key = useCurrentRxKey()
  const rx = usePrescriptions((st) => st.drafts[key])
  React.useEffect(() => {
    if (!rx) ensureRxDraft(key)
  }, [rx, key])
  /** Opens the next screen on this same visit. */
  const go = (screen: string) => {
    selectRx(key)
    nav.navigate(screen)
  }
  return { key, rx, go }
}

const ADVICE_TEMPLATES = ['Restrict salt intake to under 5 g per day.', 'Home BP log twice weekly, morning and evening.', 'Brisk walk 30 minutes, five days a week.', 'Review immediately if symptoms worsen.']
const entrySchema = z.object({ value: z.string().trim().min(2, 'Enter a value') })

/* ============================================ 25 — Create prescription === */

type EditorState = { index?: number; catalog?: CatalogMedicine; medicine?: PrescribedMedicine } | null

export function CreatePrescriptionScreen() {
  const { key, rx, go } = useCurrentRx()
  const patient = useRecords((st) => st.patientById(rx?.patientId ?? ''))
  // Live: the patient's allergies and current medicines from the server before prescribing (the
  // allergy banner and the add-medicine check read them; a repeat within a minute is skipped).
  const apptId = rx?.apptId
  React.useEffect(() => {
    if (LIVE && apptId) loadAppointment(apptId).catch(() => undefined)
  }, [apptId])
  const updateDraft = usePrescriptions((st) => st.updateDraft)
  const saveMedicine = usePrescriptions((st) => st.saveMedicine)
  const removeMedicine = usePrescriptions((st) => st.removeMedicine)
  const [query, setQuery] = React.useState('')
  const [editor, setEditor] = React.useState<EditorState>(null)
  const [investigationOpen, setInvestigationOpen] = React.useState(false)
  const [templates, setTemplates] = React.useState(false)
  const [noMedicines, setNoMedicines] = React.useState(false)
  const investigationForm = useZodForm(entrySchema, { value: '' })
  // Live: medicine search answers arrive asynchronously; re-render when they do.
  useMedicineSearch((s) => s.version)
  // The consult's mode and follow-up decide which TPG lists can be prescribed.
  const appt = useAppointments((st) => st.appointments.find((a) => a.id === rx?.apptId))
  const consult = appt ? { mode: appt.mode, isFollowUp: appt.isFollowUp } : undefined
  // Live: the medicines this doctor prescribed most recently; the demo keeps the blueprint's.
  const docs = usePrescriptions((st) => st.docs)
  const recent = React.useMemo(
    () =>
      LIVE
        ? [...new Set(Object.values(docs).sort((a, b) => b.id.localeCompare(a.id)).flatMap((d) => d.medicines.map((m) => m.name)))].slice(0, 4)
        : ['Telma 40', 'Ecosprin 75', 'Met XL 25', 'Nitrocontin 2.6'],
    [docs],
  )

  if (!rx) return <Screen background="bg-canvas" padBottom={false}><Div /></Screen>

  const unresolved = rx.medicines.flatMap((m) => unresolvedForMedicine(m, patient.allergies))
  const overridden = rx.medicines.filter((m) => m.allergyOverride).length
  const results = query.trim() ? searchMedicines(query).slice(0, 6) : []

  const addFromChip = (label: string) => {
    const catalog = resolveRecentChip(label)
    if (catalog && tpgBlock(catalog, consult)) showToast(`${catalog.name}: ${tpgBlock(catalog, consult)}`, 'critical')
    else if (catalog) setEditor({ catalog })
    // Live: a medicine the catalogue on the phone doesn't know yet is looked up on the server.
    else if (LIVE) setQuery(label)
  }
  const toReview = () => {
    if (!canSendRx(rx)) {
      setNoMedicines(true)
      return
    }
    setNoMedicines(false)
    updateDraft(key, { reviewed: true })
    go('dr-rx-review')
  }
  const addInvestigation = investigationForm.handleSubmit((v) => {
    updateDraft(key, { investigations: [...rx.investigations, v.value.trim()] })
    investigationForm.reset({ value: '' })
    setInvestigationOpen(false)
  })

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Create prescription" subtitle={patient.name} />

      <Div className="flex-1 gap-3 px-5 pb-[140px] pt-4">
        {/* Patient strip with the allergy guard-rail */}
        <Card elevation="tile" padded={false}>
          <Div className="flex-row items-center gap-3 p-3.5">
            <PatientAvatar patient={patient} size={42} />
            <Div className="min-w-0 flex-1">
              <P className="truncate text-title-sm text-ink-900">{patient.name}</P>
              <PatientMeta patient={patient} extra={patient.blood} />
            </Div>
            <Span className="shrink-0 text-caption tabular-nums text-ink-400">{rx.date}</Span>
          </Div>
          {patient.allergies.length > 0 && (
            <Div className="flex-row items-center gap-2 border-t border-ink-100 bg-critical-50 px-3.5 py-2.5">
              <AlertTriangle className="h-[14px] w-[14px] shrink-0 text-critical-600" strokeWidth={2.4} />
              <P className="text-body-sm font-semibold text-critical-700">
                Allergic to {patient.allergies.join(', ')} — checked against every medicine added
              </P>
            </Div>
          )}
        </Card>

        {/* Diagnosis */}
        <Card elevation="tile">
          <Div className="mb-2 flex-row items-center justify-between">
            <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Diagnosis</P>
            <Btn
              onPress={() => go('dr-notes')}
              className="tap text-body-sm font-semibold text-brand-600"
            >
              Edit
            </Btn>
          </Div>
          {rx.diagnosis.map((d) => (
            <Div key={d} className="flex-row items-center gap-2.5 rounded-[11px] bg-ink-50 px-3.5 py-2.5">
              <Span className="h-[5px] w-[5px] shrink-0 rounded-full bg-critical-600" />
              <P className="min-w-0 flex-1 text-body font-medium text-ink-900">{d}</P>
            </Div>
          ))}
        </Card>

        {/* Medicines */}
        <Div>
          <SectionHeader title="Medicines" subtitle={`${rx.medicines.length} added`} className="!px-0 pb-2.5" />
          <Div className="gap-2.5">
            {rx.medicines.map((m, i) => (
              <Card key={`${m.name}-${i}`} elevation="tile" padded={false}>
                <Div className="flex-row items-start gap-3 p-3.5 pb-2.5">
                  <Span className="flex-col h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
                    {i + 1}
                  </Span>
                  <Div className="min-w-0 flex-1">
                    <P className="text-title-sm leading-[20px] text-ink-900">{m.name}</P>
                    <P className="mt-0.5 text-body-sm text-ink-500">{m.strength}</P>
                  </Div>
                  <Div className="flex-row shrink-0 gap-1">
                    <IconButton size={30} label="Edit" onClick={() => setEditor({ index: i, medicine: m })}>
                      <Pencil className="h-[13px] w-[13px] text-ink-500" strokeWidth={2.3} />
                    </IconButton>
                    <IconButton size={30} label="Remove" onClick={() => removeMedicine(key, i)}>
                      <Trash2 className="h-[13px] w-[13px] text-critical-600" strokeWidth={2.3} />
                    </IconButton>
                  </Div>
                </Div>

                <Div className=" grid-cols-4 gap-px border-t border-ink-100 bg-ink-100">
                  {[
                    { l: 'Dosage', v: m.dosage },
                    { l: 'Frequency', v: m.frequency.split(' — ')[0] },
                    { l: 'Duration', v: m.duration },
                    { l: 'Food', v: m.food },
                  ].map((x) => (
                    <Div key={x.l} className="bg-white px-2 py-2.5 text-center">
                      <P className="text-[9.5px] font-semibold uppercase tracking-wide text-ink-400">{x.l}</P>
                      <P className="mt-0.5 text-[11.5px] font-bold leading-[14px] text-ink-900">{x.v}</P>
                    </Div>
                  ))}
                </Div>

                <P className="px-3.5 py-2.5 text-caption italic leading-[16px] text-ink-500">{m.instructions}</P>
                {m.allergyOverride && (
                  <Div className="flex-row items-start gap-2 border-t border-critical-200 bg-critical-50 px-3.5 py-2.5">
                    <AlertTriangle className="mt-[1px] h-[13px] w-[13px] shrink-0 text-critical-600" strokeWidth={2.4} />
                    <P className="min-w-0 flex-1 text-caption font-semibold text-critical-700">
                      Allergy override · {m.allergyOverride.allergens.join(', ')} — {m.allergyOverride.reason}
                    </P>
                  </Div>
                )}
              </Card>
            ))}
          </Div>

          {/* Add medicine — the search-first pattern doctors expect */}
          <Div className="mt-2.5 rounded-tile bg-white p-3.5 shadow-tile">
            <SearchInput placeholder="Search medicine by brand or salt" value={query} onChange={setQuery} />
            {results.length > 0 && (
              <Div className="mt-2 overflow-hidden rounded-[11px] border border-ink-100">
                {results.map((m) => {
                  const blocked = tpgBlock(m, consult)
                  const label = tpgLabel(m)
                  return (
                    <Btn
                      key={m.id}
                      disabled={Boolean(blocked)}
                      accessibilityLabel={blocked ? `${m.name}: ${blocked}` : undefined}
                      onPress={() => {
                        if (blocked) return
                        setQuery('')
                        setEditor({ catalog: m })
                      }}
                      className={`${blocked ? 'opacity-60' : 'tap'} flex-row w-full items-center gap-2 border-b-[0.5px] border-ink-900/10 bg-white px-3 py-2.5 text-left`}
                    >
                      <Div className="min-w-0 flex-1">
                        <P className="truncate text-body font-semibold text-ink-900">{m.name}</P>
                        <P className="truncate text-caption text-ink-500">{[m.strength, label].filter(Boolean).join(' · ')}</P>
                        {blocked && <P className="truncate text-caption font-semibold text-critical-700">{blocked}</P>}
                      </Div>
                      {blocked ? <StatusBadge tone="critical">Not allowed</StatusBadge> : <Plus className="h-[14px] w-[14px] text-brand-600" strokeWidth={2.6} />}
                    </Btn>
                  )
                })}
              </Div>
            )}
            {recent.length > 0 && <Div className="mt-2.5 flex-row flex-wrap gap-1.5">
              <Span className="text-caption text-ink-400">Recent:</Span>
              {recent.map((m) => (
                <Btn
                  key={m}
                  onPress={() => addFromChip(m)}
                  className="tap inline-flex flex-row items-center gap-1 rounded-chip bg-ink-50 px-2.5 py-1 text-caption font-medium text-ink-600"
                >
                  <Plus className="h-[11px] w-[11px]" strokeWidth={2.6} />
                  {m}
                </Btn>
              ))}
            </Div>}
            <Button
              variant="secondary"
              size="md"
              className="mt-3"
              onClick={() => setEditor({})}
              icon={<Plus className="h-[16px] w-[16px]" strokeWidth={2.6} />}
            >
              Add Medicine
            </Button>
          </Div>
        </Div>

        {/* Investigations */}
        <Card elevation="tile">
          <Div className="mb-2 flex-row items-center justify-between">
            <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Investigations advised</P>
            <Btn
              onPress={() => setInvestigationOpen(true)}
              className="tap flex-row items-center gap-1 text-body-sm font-semibold text-brand-600"
            >
              <Plus className="h-[14px] w-[14px]" strokeWidth={2.6} />
              Add
            </Btn>
          </Div>
          <Div className="flex-row flex-wrap gap-1.5">
            {rx.investigations.map((x) => (
              <Div key={x} onPress={() => updateDraft(key, { investigations: rx.investigations.filter((v) => v !== x) })}>
                <MetaChip>{x}</MetaChip>
              </Div>
            ))}
          </Div>
        </Card>

        {/* Advice */}
        <Card elevation="tile">
          <Div className="mb-2 flex-row items-center justify-between">
            <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Advice</P>
            <Btn onPress={() => setTemplates(true)} className="tap flex-row items-center gap-1 text-body-sm font-semibold text-brand-600">
              <Sparkles className="h-[13px] w-[13px]" strokeWidth={2.4} />
              Template
            </Btn>
          </Div>
          <TextArea
            value={rx.advice.join('\n')}
            onChangeText={(v: string) => updateDraft(key, { advice: v.split('\n') })}
            className="min-h-[92px] !text-body"
          />
        </Card>

        {/* Follow-up */}
        <Card elevation="tile">
          <Div className="flex-row items-center justify-between">
            <Div className="min-w-0">
              <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Follow-up</P>
              <P className="mt-1 text-body-lg font-semibold text-ink-900">{rx.followUp.date}</P>
            </Div>
            <Toggle on={rx.followUp.required} onClick={() => updateDraft(key, { followUp: { ...rx.followUp, required: !rx.followUp.required } })} />
          </Div>
          <Divider className="my-3" />
          <Btn
            onPress={() => go('dr-followup')}
            className="tap flex-row w-full items-center justify-between text-left"
          >
            <Span className="flex-row items-center gap-2.5">
              {React.createElement(MODE[rx.followUp.mode].Icon, { className: 'h-[15px] w-[15px] text-ink-500', strokeWidth: 2.2 })}
              <Span className="text-body text-ink-700">{MODE[rx.followUp.mode].full} · 15 min</Span>
            </Span>
            <ChevronRight className="h-[16px] w-[16px] text-ink-300" />
          </Btn>
        </Card>
      </Div>

      <StickyBar>
        <FieldError message={noMedicines && !canSendRx(rx) ? NOTHING_TO_SEND : undefined} />
        <Div className="mb-2.5 flex-row items-center justify-between">
          <Span className="text-caption text-ink-500">
            {rx.medicines.length} {rx.medicines.length === 1 ? 'medicine' : 'medicines'} · {rx.followUp.required ? '1 follow-up' : 'No follow-up'}
          </Span>
          {unresolved.length > 0 ? (
            <Span className="text-caption font-semibold text-critical-700">Allergy conflict</Span>
          ) : overridden > 0 ? (
            <Span className="text-caption font-semibold text-critical-700">
              {overridden} allergy {overridden === 1 ? 'override' : 'overrides'}
            </Span>
          ) : (
            <Span className="text-caption font-semibold text-vital-700">No interactions found</Span>
          )}
        </Div>
        <Button onClick={toReview}>Review Prescription</Button>
      </StickyBar>

      {editor && (
        <MedicineSheet
          initial={editor.catalog}
          editing={editor.medicine}
          allergies={patient.allergies}
          consult={consult}
          onSave={(m) => {
            saveMedicine(key, m, editor.index)
            setEditor(null)
          }}
          onClose={() => setEditor(null)}
        />
      )}

      <ModalSheet
        visible={investigationOpen}
        title="Add investigation"
        onClose={() => setInvestigationOpen(false)}
        footer={<Button onClick={addInvestigation}>Add</Button>}
      >
        <Div className="pb-2">
          <FormInput control={investigationForm.control} name="value" label="Investigation" required autoFocus />
        </Div>
      </ModalSheet>

      <ModalSheet visible={templates} title="Advice templates" subtitle="Tap to add" onClose={() => setTemplates(false)}>
        <Div className="gap-2 pb-2">
          {ADVICE_TEMPLATES.filter((t) => !rx.advice.includes(t)).map((t) => (
            <Btn key={t} onPress={() => updateDraft(key, { advice: [...rx.advice, t] })} className="tap w-full rounded-tile bg-ink-50 px-3.5 py-3 text-left">
              <P className="text-body text-ink-800">{t}</P>
            </Btn>
          ))}
        </Div>
      </ModalSheet>
    </Screen>
  )
}

/* ============================================ 26 — Prescription review === */

export function ReviewPrescriptionScreen() {
  const nav = useNav()
  const { key, rx: draft, go } = useCurrentRx()
  const [viewRxId, setViewRxId] = React.useState(() => useSelection.getState().viewRxId)
  const viewed = usePrescriptions((st) => (viewRxId ? st.docs[viewRxId] : undefined))
  const doctor = useDoctor((st) => st.profile)
  // The one asked for, or nothing: never the draft of whichever visit was open before.
  const rx = viewRxId ? viewed : draft
  const [missing, setMissing] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (LIVE && viewRxId && !viewed) loadPrescription(viewRxId).catch((e: unknown) => setMissing(e instanceof Error ? e.message : 'Try again in a moment.'))
  }, [viewRxId, viewed])
  const patient = useRecords((st) => st.patientById(rx?.patientId ?? ''))
  const appointment = useAppointments((st) => st.appointments.find((a) => a.id === rx?.apptId))
  const [sending, setSending] = React.useState(false)
  const [blocked, setBlocked] = React.useState<string | null>(null)
  const [withdrawing, setWithdrawing] = React.useState(false)
  const [askDiagnosis, setAskDiagnosis] = React.useState(false)
  const replaced = usePrescriptions((st) => Boolean(rx?.apptId && hasIssuedRx(st.docs, rx.apptId)))

  if (!rx)
    return (
      <Screen background="bg-canvas" padBottom={false}>
        <ScreenHeader title="Prescription" subtitle={viewRxId ?? undefined} />
        <Div className="flex-1 flex-col justify-center pb-[120px]">
          {LIVE && viewRxId && !missing ? (
            <LoadingState label="Opening the prescription…" />
          ) : (
            <StateBlock icon={<FileX2 className="h-[31px] w-[31px]" strokeWidth={1.8} />} title="Prescription not found" body={missing ?? 'There is no prescription to show for this visit.'} />
          )}
        </Div>
      </Screen>
    )
  const readOnly = rx.status === 'sent'
  const cancelled = rx.cancelled

  const send = async () => {
    setAskDiagnosis(false)
    setSending(true)
    const result = await sendPrescription(key)
    setSending(false)
    if (result.ok) {
      go('dr-rx-sent')
    } else if (result.reason === 'failed') {
      go('dr-st-rx-failed')
    } else if (result.reason === 'allergy') {
      setBlocked(result.unresolved.map((c) => `${c.medicine} — ${c.allergen}`).join('; '))
    } else if (result.reason === 'empty') {
      showToast(NOTHING_TO_SEND, 'critical')
    }
  }
  const share = () => void Share.share({ message: `Prescription ${rx.id} for ${patient.name}` }).catch(() => undefined)

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader
        title="Review prescription"
        subtitle={rx.id}
        right={
          // Only an issued prescription has a code worth sharing (a draft's id is a local placeholder).
          rx.status === 'sent' && !cancelled ? (
            <IconButton size={36} label="Share" onClick={share}>
              <Share2 className="h-[16px] w-[16px] text-ink-700" strokeWidth={2.2} />
            </IconButton>
          ) : undefined
        }
      />

      <Div className="flex-1 px-4 pb-[140px] pt-4">
        {cancelled && (
          <Div className="mb-3">
            <Banner
              tone="critical"
              icon={<FileX2 className="h-[16px] w-[16px] text-critical-700" strokeWidth={2.2} />}
              title="Withdrawn: this prescription no longer stands"
              body={cancelled.reason ? `Reason: ${cancelled.reason}` : undefined}
            />
          </Div>
        )}
        {/* The document exactly as the patient will receive it */}
        <Div className="overflow-hidden rounded-card bg-white shadow-card">
          <Div className="px-5 pb-4 pt-5">
            <Div className="flex-row items-start justify-between gap-4">
              <Logo variant="wordmark" width={88} />
              <Div className="text-right">
                <P className="text-[10px] font-bold uppercase tracking-[.1em] text-ink-400">Digital Prescription</P>
                <P className="mt-1 text-caption tabular-nums text-ink-600">{rx.id}</P>
              </Div>
            </Div>
            <Div className="mt-3 flex-row items-center gap-2">
              <EcgLine width={110} height={13} stroke="#0068C8" opacity={0.5} />
              <Span className="h-px flex-1 bg-gradient-to-r from-gold/60 to-transparent" />
            </Div>
          </Div>

          <Div className="bg-brand-50/60 px-5 py-3.5">
            <Div className="flex-row items-start gap-2.5">
              <Stethoscope className="mt-[2px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.1} />
              <Div className="min-w-0">
                <P className="text-title-sm text-ink-900">{doctor.name}</P>
                <P className="text-body-sm text-ink-600">{doctor.qualification}</P>
                <P className="mt-0.5 text-caption text-ink-500">
                  {doctor.title} · {doctor.hospital}
                </P>
                <P className="mt-1 text-caption text-ink-400">
                  Reg. No. {doctor.regNo} · {doctor.council}
                </P>
              </Div>
            </Div>
          </Div>

          <Div className=" grid-cols-2 divide-x divide-ink-100 border-b border-ink-100">
            <Div className="px-5 py-3.5">
              <P className="text-[10px] font-bold uppercase tracking-[.08em] text-ink-400">Patient</P>
              <P className="mt-1.5 text-body-lg font-semibold text-ink-900">{patient.name}</P>
              <P className="text-caption text-ink-500">
                {ageSex(patient)}
              </P>
              <P className="mt-0.5 text-caption tabular-nums text-ink-400">{patient.id}</P>
            </Div>
            <Div className="px-5 py-3.5">
              <P className="text-[10px] font-bold uppercase tracking-[.08em] text-ink-400">Date</P>
              <P className="mt-1.5 text-body-lg font-semibold text-ink-900">{rx.date}</P>
              <P className="text-caption text-ink-500">{appointment ? MODE[appointment.mode].full : 'Video consultation'}</P>
            </Div>
          </Div>

          {rx.diagnosis.length > 0 && <Block title="Diagnosis">
            {rx.diagnosis.map((d) => (
              <Div key={d} className="flex-row gap-2.5">
                <Span className="mt-[7px] h-[5px] w-[5px] shrink-0 rounded-full bg-critical-600" />
                <P className="text-body-lg font-medium leading-[21px] text-ink-900">{d}</P>
              </Div>
            ))}
          </Block>}

          <Block
            title="Medication"
            trailing={<Span className="rounded-[6px] bg-brand-600 px-1.5 py-[3px] font-display text-[11px] font-extrabold tracking-[.02em] text-white">Rx</Span>}
          >
            <Div className="gap-3">
              {rx.medicines.length === 0 && <P className="text-body text-ink-500">No medicines prescribed</P>}
              {rx.medicines.map((m, i) => (
                <Div key={`${m.name}-${i}`} className="rounded-tile bg-ink-50/70 p-3.5">
                  <Div className="flex-row items-start gap-2.5">
                    <Span className="flex-col h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
                      {i + 1}
                    </Span>
                    <Div className="min-w-0 flex-1">
                      <P className="text-body-lg font-bold leading-[20px] text-ink-900">{m.name}</P>
                      <P className="text-body-sm text-ink-500">{m.strength}</P>
                    </Div>
                  </Div>
                  <Div className="mt-2.5  grid-cols-4 gap-2 pl-[32px]">
                    {[
                      { l: 'Dosage', v: m.dosage },
                      { l: 'Frequency', v: m.frequency.split(' — ')[0] },
                      { l: 'Duration', v: m.duration },
                      { l: 'Food', v: m.food },
                    ].map((x) => (
                      <Div key={x.l}>
                        <P className="text-[9px] font-semibold uppercase tracking-[.04em] text-ink-400">{x.l}</P>
                        <P className="mt-0.5 text-[11.5px] font-semibold leading-[14px] text-ink-800">{x.v}</P>
                      </Div>
                    ))}
                  </Div>
                  <P className="mt-2.5 pl-[32px] text-caption italic leading-[16px] text-ink-500">{m.instructions}</P>
                  {m.allergyOverride && (
                    <P className="mt-2 pl-[32px] text-caption font-semibold text-critical-700">
                      Prescribed despite allergy to {m.allergyOverride.allergens.join(', ')}: {m.allergyOverride.reason}
                    </P>
                  )}
                </Div>
              ))}
            </Div>
          </Block>

          <Block title="Advice">
            <Div className="gap-2">
              {rx.advice.map((a) => (
                <Div key={a} className="flex-row gap-2.5 text-body leading-[21px] text-ink-700">
                  <Span className="mt-[8px] h-[4px] w-[4px] shrink-0 rounded-full bg-ink-300" />
                  {a}
                </Div>
              ))}
            </Div>
          </Block>

          {rx.investigations.length > 0 && <Block title="Investigations advised">
            <Div className="flex-row flex-wrap gap-1.5">
              {rx.investigations.map((x) => (
                <MetaChip key={x}>{x}</MetaChip>
              ))}
            </Div>
          </Block>}

          <Block title="Follow-up" last>
            <Div className="flex-row items-start gap-2.5 rounded-tile bg-brand-50 p-3.5">
              <Clock className="mt-[1px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.2} />
              <Div className="min-w-0">
                <P className="text-body-sm font-semibold text-brand-700">
                  {rx.followUp.required ? `${rx.followUp.date} · ${MODE[rx.followUp.mode].full}` : 'No follow-up scheduled'}
                </P>
                <P className="mt-0.5 text-body-sm text-brand-700/80">{rx.followUp.note}</P>
              </Div>
            </Div>
          </Block>

          <Div className="flex-row items-end justify-between border-t border-ink-100 px-5 py-4">
            <Div className="min-w-0">
              <P className="text-caption text-ink-400">Digitally signed by</P>
              <P className="mt-0.5 truncate text-body-sm font-bold text-ink-900">{doctor.name}</P>
              <P className="text-caption text-ink-400">{rx.date} · {LIVE ? rx.time ?? nowTime() : '5:44 PM'}</P>
            </Div>
            <DoctorAvatar src={doctor.photo} name={doctor.name} size={44} />
          </Div>

          <P className="border-t border-ink-100 bg-ink-50/60 px-5 py-2.5 text-center text-[10px] leading-[14px] text-ink-400">
            Computer-generated prescription issued through KDC+. Valid without a physical signature.
          </P>
        </Div>
      </Div>

      {!readOnly && (
        <StickyBar>
          {blocked && (
            <Div className="mb-2.5 flex-row items-start gap-2 rounded-[11px] bg-critical-50 px-3 py-2">
              <AlertTriangle className="mt-[1px] h-[14px] w-[14px] shrink-0 text-critical-600" strokeWidth={2.4} />
              <P className="min-w-0 flex-1 text-caption font-semibold text-critical-700">
                Allergy not overridden: {blocked}. Edit the prescription to continue.
              </P>
            </Div>
          )}
          <Div className="flex-row gap-2.5">
            <Button
              variant="tertiary"
              block={false}
              className="w-[56px] !px-0"
              aria-label="Edit prescription"
              onClick={() => go('dr-rx-create')}
            >
              <Pencil className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </Button>
            {/* Long-press sends with a simulated network failure, to reach the failure path. */}
            <Button
              className="flex-1"
              loading={sending}
              // The diagnosis is optional: ask once, then send either way.
              onClick={() => (rx.diagnosis.length ? void send() : setAskDiagnosis(true))}
              onLongPress={() => {
                injectFailure('prescriptions.send')
                send()
              }}
              icon={<Send className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            >
              Send Prescription
            </Button>
          </Div>
        </StickyBar>
      )}
      {readOnly && !cancelled && (
        <StickyBar>
          <Button
            variant="tertiary"
            onClick={() => {
              // Withdrawing drops the visit's draft: stay on this document.
              setViewRxId(rx.id)
              setWithdrawing(true)
            }}
            icon={<FileX2 className="h-[16px] w-[16px]" strokeWidth={2.2} />}
          >
            Withdraw prescription
          </Button>
        </StickyBar>
      )}
      {cancelled && rx.apptId && !replaced && (
        <StickyBar>
          <Button
            onClick={async () => {
              if (await writePrescriptionFor(rx.apptId!)) nav.navigate('dr-rx-create')
            }}
            icon={<Pencil className="h-[16px] w-[16px]" strokeWidth={2.2} />}
          >
            Write corrected prescription
          </Button>
        </StickyBar>
      )}
      <Modal
        visible={askDiagnosis}
        onClose={() => setAskDiagnosis(false)}
        icon={<Stethoscope className="h-[26px] w-[26px] text-brand-600" strokeWidth={2} />}
        title="No diagnosis added"
        body={`Add a diagnosis in the clinical notes, or send this prescription to ${patient.name} without one.`}
        actions={
          <>
            <Button
              onClick={() => {
                setAskDiagnosis(false)
                go('dr-notes')
              }}
            >
              Add a diagnosis
            </Button>
            <Button variant="tertiary" onClick={send}>
              Skip & send prescription
            </Button>
          </>
        }
      />
      <WithdrawSheet visible={withdrawing} rxId={rx.id} onClose={() => setWithdrawing(false)} />
    </Screen>
  )
}

/** Withdrawing an issued prescription: a reason is required (the patient and the pharmacy see it). */
function WithdrawSheet({ visible, rxId, onClose }: { visible: boolean; rxId: string; onClose: () => void }) {
  const [reason, setReason] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const valid = reason.trim().length >= 3
  const confirm = async () => {
    if (!valid || busy) return
    setBusy(true)
    const ok = await withdrawPrescription(rxId, reason.trim().slice(0, 255))
    setBusy(false)
    if (ok) {
      setReason('')
      onClose()
      showToast('Prescription withdrawn. The patient has been told.', 'info')
    }
  }
  return (
    <ModalSheet
      visible={visible}
      title="Withdraw prescription?"
      subtitle={rxId}
      onClose={onClose}
      footer={
        <Div className="gap-2.5">
          <Button variant="danger" loading={busy} disabled={!valid} onClick={confirm}>
            Withdraw
          </Button>
          <Button variant="tertiary" onClick={onClose}>
            Keep it
          </Button>
        </Div>
      }
    >
      <P className="pb-2 text-body leading-[22px] text-ink-600">
        The patient is told it no longer stands, and a pharmacy it was sent to is told not to dispense it. This can’t be undone; you can then write a corrected prescription for the same consultation.
      </P>
      <TextArea value={reason} onChangeText={setReason} maxLength={255} placeholder="Reason (e.g. wrong dose)" className="min-h-[80px]" />
    </ModalSheet>
  )
}

function Block({
  title,
  children,
  trailing,
  last,
}: {
  title: string
  children: React.ReactNode
  trailing?: React.ReactNode
  last?: boolean
}) {
  return (
    <Div className={`px-5 py-4 ${last ? '' : 'border-b border-ink-100'}`}>
      <Div className="mb-2.5 flex-row items-center justify-between">
        <P className="text-[10px] font-bold uppercase tracking-[.1em] text-ink-400">{title}</P>
        {trailing}
      </Div>
      {children}
    </Div>
  )
}

/* ============================================== 27 — Prescription sent === */

export function PrescriptionSentScreen() {
  const nav = useNav()
  const commissionPct = useEarnings((st) => st.commissionPct)
  const { rx, go } = useCurrentRx()
  const patient = useRecords((st) => st.patientById(rx?.patientId ?? ''))
  const appt = useAppointments((st) => st.appointments.find((a) => a.id === rx?.apptId))
  const netFee = Math.round((appt?.fee ?? 0) * (1 - commissionPct / 100))
  if (!rx) return <Screen background="bg-white" padBottom={false}><Div /></Screen>

  // Live: the follow-up went out with the prescription (it can't be added after issuing).
  const nextStep = () => go(!LIVE && rx.followUp.required && !rx.followUp.scheduled ? 'dr-followup' : 'dr-consult-complete')

  return (
    <Screen background="bg-white" padBottom={false}>
      <Div className="flex-1 px-6 pb-[150px]">
        <Div className=" flex-col items-center pt-10">
          <Div className="relative flex-col h-[88px] w-[88px] items-center justify-center">
            <Span className="absolute inset-0 animate-pulseRing rounded-full bg-vital-600/20" />
            <Span className="relative flex-col h-[64px] w-[64px] items-center justify-center rounded-full bg-vital-600 shadow-[0_10px_28px_-8px_rgba(48,152,64,.6)]">
              <Check className="h-[31px] w-[31px] text-white" strokeWidth={3.2} />
            </Span>
          </Div>
          <P className="mt-6 text-center font-display text-[25px] font-extrabold leading-[30px] tracking-[-0.5px] text-ink-900">
            Prescription sent
          </P>
          <P className="mt-2 max-w-[290px] text-center text-body-lg leading-[23px] text-ink-500">
            {rx.pharmacy
              ? `${patient.name} has it in the KDC+ app, and a copy went to ${rx.pharmacy.name} for collection.`
              : `${patient.name} has it in the KDC+ app${rx.medicines.length ? ' and can order the medicines directly' : ''}.`}
          </P>
        </Div>

        <Card elevation="card" padded={false} className="mt-7 overflow-hidden">
          <Div className="flex-row items-center gap-3.5 p-4">
            <PatientAvatar patient={patient} size={46} />
            <Div className="min-w-0 flex-1">
              <P className="truncate text-title-sm text-ink-900">{patient.name}</P>
              <PatientMeta patient={patient} />
            </Div>
            <StatusBadge tone="success" dot>
              {LIVE ? 'Sent' : 'Delivered'}
            </StatusBadge>
          </Div>
          <Divider />
          <Div className="p-4">
            <KeyValue label="Prescription ID" value={rx.id} />
            <KeyValue label="Date" value={rx.date} />
            {rx.medicines.length ? (
              <KeyValue label="Medicines" value={`${rx.medicines.length} ${rx.medicines.length === 1 ? 'item' : 'items'}`} />
            ) : (
              <KeyValue label="Includes" value={rx.investigations.length ? (rx.advice.length ? 'Tests and advice' : 'Tests') : 'Advice'} />
            )}
            <KeyValue label="Follow-up" value={rx.followUp.required ? rx.followUp.date : 'Not required'} tone={rx.followUp.required ? 'success' : undefined} />
            {LIVE && rx.mode === 'clinic' && rx.medicines.length ? (
              <KeyValue label="Pharmacy" value={rx.pharmacy ? `${rx.pharmacy.name} · ${rx.pharmacy.matchedBy}` : 'No partner pharmacy near the clinic'} tone={rx.pharmacy ? 'success' : undefined} />
            ) : null}
          </Div>
        </Card>

        <Div className="mt-5 rounded-card bg-brand-50 p-4">
          <P className="text-body-sm font-bold text-brand-700">Consultation closed</P>
          <Div className="mt-2.5 gap-2">
            {[
              'Clinical notes saved to the patient record.',
              rx.followUp.required
                ? LIVE
                  ? `Follow-up advised for ${dayMonthLong(rx.followUp.date)}. The patient books it.`
                  : `Follow-up added to your calendar for ${dayMonthLong(rx.followUp.date)}.`
                : 'No follow-up required for this consultation.',
              LIVE
                ? `${rupee(netFee)} (after the ${commissionPct}% KDC+ fee) added to your next settlement.`
                : `${rupee(appt?.fee ?? 800)} added to this week's settlement.`,
            ].map((t) => (
              <Div key={t} className="flex-row gap-2.5 text-body-sm leading-[19px] text-brand-700/90">
                <Check className="mt-[3px] h-[13px] w-[13px] shrink-0" strokeWidth={3} />
                {t}
              </Div>
            ))}
          </Div>
        </Div>
      </Div>

      <StickyBar>
        <Div className="gap-2.5">
          <Button onClick={nextStep}>Done</Button>
          <Div className="flex-row gap-2.5">
            <Button
              variant="tertiary"
              className="flex-1"
              onClick={() => {
                useSelection.getState().select({ viewRxId: rx.id })
                nav.navigate('dr-rx-review')
              }}
            >
              View prescription
            </Button>
            {!LIVE && (
              <Button variant="tertiary" className="flex-1" onClick={() => go('dr-followup')}>
                Start follow-up
              </Button>
            )}
          </Div>
        </Div>
      </StickyBar>
    </Screen>
  )
}

/* ================================================== 30 — Follow-up ======= */

const FOLLOW_UP_PRESETS = [
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
  { label: '4 weeks', days: 28 },
  { label: '3 months', days: 91 },
]

export function FollowUpScreen() {
  const nav = useNav()
  const { key, rx, go } = useCurrentRx()
  const patient = useRecords((st) => st.patientById(rx?.patientId ?? ''))
  const fees = useDoctor((st) => st.profile.fees)
  const dates = React.useMemo(() => dateOptions(120), [])
  const form = useZodForm<FollowUpForm>(followUpSchema, {
    required: rx?.followUp.required ?? true,
    date: rx?.followUp.date || longDate(addDays(TODAY_KEY, 28)),
    // An older audio follow-up becomes video: audio is no longer offered.
    mode: rx?.followUp.mode && rx.followUp.mode !== 'audio' ? rx.followUp.mode : 'video',
    note: rx?.followUp.note ?? '',
  })
  const { field: required } = useController({ control: form.control, name: 'required' })
  const { field: date, fieldState: dateState } = useController({ control: form.control, name: 'date' })
  const { field: mode } = useController({ control: form.control, name: 'mode' })
  const { field: note, fieldState: noteState } = useController({ control: form.control, name: 'note' })

  const submit = form.handleSubmit((v) => {
    if (LIVE && !rx) return showToast('Couldn’t save the follow-up', 'critical', 'Open the consultation again and add it from there.')
    scheduleFollowUp(key, v, keyOfLabel(v.date, dates))
    // Live: it only goes out with the prescription, so nothing is completed here.
    if (LIVE) {
      if (rx?.status !== 'sent') showToast(v.required ? 'Follow-up added. It goes out with the prescription.' : 'No follow-up on this prescription', v.required ? 'success' : 'info')
      return nav.back()
    }
    go('dr-consult-complete')
  })

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Schedule follow-up" subtitle={patient.name} />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        <Card elevation="tile">
          <Div className="flex-row items-center justify-between">
            <Div className="min-w-0">
              <P className="text-title-sm text-ink-900">Follow-up required</P>
              <P className="mt-0.5 text-body-sm text-ink-500">Patient is notified and can book directly</P>
            </Div>
            <Toggle on={required.value} onClick={() => required.onChange(!required.value)} />
          </Div>
        </Card>

        <Card elevation="tile">
          <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">When</P>
          <Div className="flex-row gap-2">
            {FOLLOW_UP_PRESETS.map((p) => {
              const label = longDate(addDays(TODAY_KEY, p.days))
              const on = date.value === label
              return (
                <Btn
                  key={p.label}
                  onPress={() => date.onChange(label)}
                  className={`tap h-[42px] flex-1 rounded-[11px] text-body-sm font-bold  ${
                    on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-700 ring-1 ring-inset  ring-ink-200'
                  }`}
                >
                  {p.label}
                </Btn>
              )
            })}
          </Div>
          <Div className="mt-3">
            <Field label="Exact date" error={dateState.error?.message}>
              <SelectField value={date.value} options={dates.map((d) => d.label)} onChange={date.onChange} title="Exact date" />
            </Field>
          </Div>
        </Card>

        <Card elevation="tile">
          <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Consultation type</P>
          <Div className="gap-2">
            {OFFERED_MODES.map((m) => {
              const { Icon, full } = MODE[m]
              const on = m === mode.value
              return (
                <Btn
                  key={m}
                  onPress={() => mode.onChange(m)}
                  className={`tap flex-row w-full items-center gap-3 rounded-[11px] px-3.5 py-3 text-left  ${
                    on ? 'bg-white ring-[1.5px] ring-inset  ring-brand-600' : 'bg-white ring-1 ring-inset  ring-ink-100'
                  }`}
                >
                  <Icon className={`h-[16px] w-[16px] shrink-0 ${on ? 'text-brand-600' : 'text-ink-500'}`} strokeWidth={2.2} />
                  <Div className="min-w-0 flex-1">
                    <P className="truncate text-body-lg font-semibold text-ink-900">{full}</P>
                    <P className="text-caption text-ink-400">{rupee(fees[m])}</P>
                  </Div>
                  <Span
                    className={`flex-col h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full ${
                      on ? 'bg-brand-600' : 'ring-1 ring-inset  ring-ink-300'
                    }`}
                  >
                    {on && <Span className="h-[6px] w-[6px] rounded-full bg-white" />}
                  </Span>
                </Btn>
              )
            })}
          </Div>
        </Card>

        <Card elevation="tile">
          <Field label="Note for the patient" hint="Appears with the follow-up reminder." error={noteState.error?.message}>
            <TextArea value={note.value} onChangeText={note.onChange} className="min-h-[80px]" />
          </Field>
        </Card>

        {!LIVE && (
          <Banner
            tone="brand"
            icon={<CalendarClock className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title="You have 4 open slots that week"
            body="The patient will see only your available times when they book."
          />
        )}
      </Div>

      <StickyBar>
        <Button onClick={submit}>{LIVE ? 'Save follow-up' : 'Schedule Follow-up'}</Button>
      </StickyBar>
    </Screen>
  )
}

/* ====================================== Consultation completed (close) === */

export function ConsultCompleteScreen() {
  const nav = useNav()
  const commissionPct = useEarnings((st) => st.commissionPct)
  const { rx } = useCurrentRx()
  const patient = useRecords((st) => st.patientById(rx?.patientId ?? ''))
  const appointments = useAppointments((st) => st.appointments)
  const active = useConsultation((st) => st.active)
  const clearActive = useConsultation((st) => st.clearActive)
  // Live: the consultation's fee settles with the next payout cycle.
  const nextPayout = useEarnings((st) => st.payout.nextPayout.date)
  // The consultation is closed: Android back goes to the dashboard, as the button does, not
  // back through the follow-up and prescription screens.
  useHardwareBack(() => {
    clearActive()
    nav.resetTo('dr-home', 'home')
  })
  if (!rx) return <Screen background="bg-white" padBottom={false}><Div /></Screen>

  const appt = appointments.find((a) => a.id === rx.apptId)
  const next = nextUpcoming(appointments, rx.apptId)
  const nextPatient = useRecords.getState().patientById(next?.patientId ?? '')
  // Live: a corrected prescription (or one after a restart) has no call timed on this phone.
  const timed = !LIVE || (active?.endedAt && active.apptId === rx.apptId)
  const seconds = active?.endedAt ? Math.round((active.endedAt - active.startedAt) / 1000) : 846
  const duration = `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} sec`
  const fee = appt?.fee ?? 800

  return (
    <Screen background="bg-white" padBottom={false}>
      <Div className="flex-1 px-6 pb-[150px]">
        <Div className=" flex-col items-center pt-9">
          <Span className="flex-col h-[64px] w-[64px] items-center justify-center rounded-[22px] bg-vital-50">
            <Check className="h-[30px] w-[30px] text-vital-600" strokeWidth={3} />
          </Span>
          <P className="mt-5 text-center font-display text-[25px] font-extrabold leading-[30px] tracking-[-0.5px] text-ink-900">
            Consultation completed
          </P>
          <P className="mt-2 text-body text-ink-500">{timed ? `${duration} · ` : ''}{rupee(LIVE ? Math.round(fee * (1 - commissionPct / 100)) : fee)} earned</P>
        </Div>

        <Card elevation="tile" padded={false} className="mt-6 overflow-hidden">
          <Div className="flex-row items-center gap-3.5 p-4">
            <PatientAvatar patient={patient} size={46} />
            <Div className="min-w-0 flex-1">
              <P className="truncate text-title-sm text-ink-900">{patient.name}</P>
              <PatientMeta patient={patient} />
            </Div>
            <StatusBadge tone="success">Closed</StatusBadge>
          </Div>
          <Divider />
          {[
            { label: 'Clinical notes', value: 'Saved', done: true },
            { label: 'Prescription', value: rx.medicines.length ? `${rx.medicines.length} ${rx.medicines.length === 1 ? 'medicine' : 'medicines'} sent` : rx.status === 'sent' ? 'Sent' : 'None', done: rx.medicines.length > 0 || rx.status === 'sent' },
            { label: 'Follow-up', value: rx.followUp.required ? rx.followUp.date : 'Not required', done: true },
            { label: 'Settlement', value: LIVE ? nextPayout : 'Wed, 8 Oct', done: false },
          ].map((r, i, arr) => (
            <Div key={r.label} className={`flex-row items-center gap-3 px-4 py-3 ${i < arr.length - 1 ? 'border-b-[0.5px] border-ink-900/10' : ''}`}>
              <Span
                className={`flex-col h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ${
                  r.done ? 'bg-vital-600' : 'bg-ink-100'
                }`}
              >
                {r.done ? (
                  <Check className="h-[12px] w-[12px] text-white" strokeWidth={3.4} />
                ) : (
                  <Clock className="h-[11px] w-[11px] text-ink-500" strokeWidth={2.6} />
                )}
              </Span>
              <Span className="min-w-0 flex-1 truncate text-body-lg text-ink-900">{r.label}</Span>
              <Span className="shrink-0 text-body-sm font-semibold text-ink-500">{r.value}</Span>
            </Div>
          ))}
        </Card>

        {next && (
          <Div className="mt-5 rounded-card bg-ink-900 p-4">
            <P className="text-caption text-white/50">Next appointment</P>
            <Div className="mt-2 flex-row items-center gap-3">
              <Span className="text-title-sm tabular-nums text-white">{next.time}</Span>
              <Span className="h-[12px] w-px bg-white/20" />
              <Span className="min-w-0 flex-1 truncate text-body-sm text-white/75">
                {nextPatient.name} · {MODE[next.mode].label}
              </Span>
              <Btn
                onPress={() => {
                  selectAppointment(next.id)
                  nav.navigate(roomFor(next))
                }}
                className="tap shrink-0 rounded-chip bg-white px-3 py-1.5 text-caption font-bold text-ink-900"
              >
                Open
              </Btn>
            </Div>
          </Div>
        )}
      </Div>

      <StickyBar>
        <Div className="gap-2.5">
          <Button
            onClick={() => {
              clearActive()
              nav.resetTo('dr-home', 'home')
            }}
          >
            Back to dashboard
          </Button>
          <Button
            variant="text"
            onClick={() => {
              useSelection.getState().select({ viewRxId: rx.id })
              nav.navigate('dr-rx-review')
            }}
          >
            View consultation record
          </Button>
        </Div>
      </StickyBar>
    </Screen>
  )
}
