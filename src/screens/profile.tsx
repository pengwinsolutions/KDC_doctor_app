import { Btn, Div, P, Span, SvgBox, SvgG, SvgPath, SvgRect } from '../components/primitives/index'
import { LIVE } from '../services/config'
import React from 'react'
import { mobileInput } from '../utils/mobileInput'
import {
  Stethoscope,
  IndianRupee,
  CalendarClock,
  Building2,
  Landmark,
  Bell,
  ShieldCheck,
  LifeBuoy,
  Settings as SettingsIcon,
  ChevronRight,
  Pencil,
  LogOut,
  Lock,
  FileCheck,
  FileText,
  MessageSquare,
  Phone,
  KeyRound,
  Trash2,
  Navigation,
  Clock,
  Plus,
  Send,
  Paperclip,
  Check,
  BellOff,
  CircleAlert,
} from '../components/primitives/icons'
import { Screen, DEVICE, isTablet } from '../components/ui/Screen'
import { ScreenHeader, HScroll } from '../components/ui/Nav'
import { Button, IconButton, StickyBar } from '../components/ui/Button'
import { Field, Input, SearchInput, Toggle } from '../components/ui/Inputs'
import { Card, Divider, Group, ListRow, SectionHeader, StatusBadge, FilterChip, KeyValue } from '../components/ui/Display'
import { Banner, ModalSheet, StateBlock } from '../components/ui/Feedback'
import { FormInput, FormSelect, FormTextArea, useZodForm } from '../components/ui/Form'
import { Logo } from '../components/ui/Logo'
import { DoctorAvatar, DoctorNav, DoctorNotificationCard, MODE, VerifiedDoctorBadge } from '../components/doctor/index'
import { rupee, supportTopics } from '../mock-data/mock'
import { ACCOUNT_TYPES, EXPERIENCE_OPTIONS, SPECIALIZATIONS, subSpecializationsFor, experienceLabel } from '../mock-data/options'
import { useNav } from '../navigation/navigation'
import { Linking } from 'react-native'
import { useController } from 'react-hook-form'
import { pickDocument } from '../platform/imagePicker'
import { useAvailability } from '../store/availability'
import { useBank } from '../store/bank'
import { useDoctor } from '../store/doctor'
import { useEarnings } from '../store/earnings'
import { saveBankDetails, selectAppointment } from '../store/flows'
import { useNotifications } from '../store/notifications'
import { useSession } from '../store/session'
import { useSelection } from '../store/selection'
import { useSettings } from '../store/settings'
import { useSupport } from '../store/support'
import { useVerification } from '../store/verification'
import { showToast } from '../store/toast'
import { openLegal } from '../domain/legal'
import { services, ServiceError } from '../services'
import { TICKET_CATEGORIES, type TicketCategory } from '../services/support'
import { openFile } from '../store/fileViewer'
import { loadTicket } from '../services/live/sync-account'
import { attachToTicket, loadHelp, type HelpAnswer, type HelpTopic } from '../services/live/support'
import { ReadOnlyField } from './auth'
import { listDevices, signOutDevice, type SignedInDevice } from '../services/live/sessions'
import { addressAutofillOn, addressOfPincode } from '../services/live/geo'
import type { DoctorNotification, DoctorProfile, NotificationCategory, OfferedMode, Qualification, SettingsState, SupportTicket, WorkingDay } from '../types'
import { OFFERED_MODES } from '../types'
import {
  bankSchema, clinicSchema, digits, feesSchema, netEarning, panSchema, passwordSchema, professionalInfoSchema, professionalInfoLiveSchema, GENDER_OPTIONS, qualificationSchema,
  ticketSchema, type BankForm, type FeesForm,
} from '../validation/schemas'

/* ============================================== 34 — Notifications ======= */

export function NotificationsScreen() {
  const nav = useNav()
  const items = useNotifications((st) => st.items)
  const markAllRead = useNotifications((st) => st.markAllRead)
  const markRead = useNotifications((st) => st.markRead)
  const [filter, setFilter] = React.useState<'All' | NotificationCategory>('All')
  // The server also sends 'Earlier' (older than a week).
  const groups = ['Today', 'Yesterday', 'This week', 'Earlier']
  const allRead = items.every((n) => !n.unread)
  const visible = items.filter((n) => filter === 'All' || n.category === filter)

  const openAction = (n: DoctorNotification) => {
    markRead(n.id)
    if (n.apptId) selectAppointment(n.apptId)
    if (n.reportId) useSelection.getState().select({ reportId: n.reportId })
    if (n.ticketId) useSelection.getState().select({ ticketId: n.ticketId })
    if (n.screen) nav.navigate(n.screen)
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <Div
        className="sticky z-30 bg-white"
        style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop, top: -DEVICE.safeTop }}
      >
        <ScreenHeader
          embedded
          title="Notifications"
          border={false}
          right={
            <Btn
              onPress={markAllRead}
              disabled={allRead}
              className="tap px-2 text-body-sm font-semibold text-brand-600 disabled:text-ink-300"
            >
              {allRead ? 'All read' : 'Mark all read'}
            </Btn>
          }
        />
        <Div className="pb-3">
          <HScroll gap={8}>
            {(['All', 'Appointments', 'Patients', 'Payments', 'System'] as const).map((f) => (
              <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
                {f}
              </FilterChip>
            ))}
          </HScroll>
        </Div>
      </Div>

      <Div className="flex-1 pb-[40px] pt-4">
        {visible.length === 0 && (
          <Div className="pt-14">
            <StateBlock
              icon={<BellOff className="h-[30px] w-[30px]" strokeWidth={1.8} />}
              title="You're all caught up"
              body="Appointment, patient and payment alerts will show here."
            />
          </Div>
        )}
        {groups.map((g) => {
          const groupItems = visible.filter((n) => n.group === g)
          if (!groupItems.length) return null
          return (
            <Div key={g} className="mb-5">
              <P className="px-5 pb-2.5 text-caption font-bold uppercase tracking-[.08em] text-ink-400">{g}</P>
              <Div className="gap-2.5 px-5">
                {groupItems.map((n) => (
                  <DoctorNotificationCard key={n.id} n={n} onPress={() => openAction(n)} onAction={() => openAction(n)} />
                ))}
              </Div>
            </Div>
          )
        })}
      </Div>
    </Screen>
  )
}

/** Live: "Mon–Sat · 6 working days", "Every day · 7 working days" or "Mon, Wed, Fri · 3 working days". */
function workingDays(week: WorkingDay[]): string {
  const on = week.map((d, i) => (d.on && d.sessions.length ? i : -1)).filter((i) => i >= 0)
  if (!on.length) return 'No working days set'
  const count = `${on.length} working day${on.length === 1 ? '' : 's'}`
  if (on.length === 7) return `Every day · ${count}`
  const run = on.every((d, k) => k === 0 || d === on[k - 1] + 1)
  const days = run && on.length > 2 ? `${week[on[0]].short}–${week[on[on.length - 1]].short}` : on.map((i) => week[i].short).join(', ')
  return `${days} · ${count}`
}

/* ============================================== 35 — Doctor profile ====== */

export function ProfileScreen() {
  const nav = useNav()
  const tablet = isTablet()
  const doctor = useDoctor((st) => st.profile)
  const bank = useBank((st) => st.bank)
  const week = useAvailability((st) => st.week)

  const practice = [
    { Icon: Stethoscope, label: 'Professional information', sub: 'Qualifications and registration', screen: 'dr-professional-info' },
    { Icon: IndianRupee, label: 'Consultation fees', sub: `${rupee(doctor.fees.video)} – ${rupee(doctor.fees.clinic)}`, screen: 'dr-fees' },
    { Icon: CalendarClock, label: 'Availability', sub: LIVE ? workingDays(week) : 'Mon–Sat · 6 working days', screen: 'dr-availability' },
    { Icon: Building2, label: 'Clinic information', sub: doctor.hospital, screen: 'dr-clinic' },
    { Icon: Landmark, label: 'Bank details', sub: bank.account ? `${bank.name} ${bank.account}` : 'Add your settlement account', screen: 'dr-bank' },
  ]
  const account = [
    { Icon: Bell, label: 'Notifications', sub: 'Push, SMS and email', screen: 'dr-notifications' },
    { Icon: ShieldCheck, label: 'Privacy & security', sub: 'Devices, access log, consent', screen: 'dr-settings' },
    { Icon: LifeBuoy, label: 'Support', sub: 'Chat, call and tickets', screen: 'dr-support' },
    { Icon: SettingsIcon, label: 'Settings', sub: 'Notifications, legal, account', screen: 'dr-settings' },
  ]

  return (
    <Screen background="bg-canvas" padTop={false} padBottom={false} statusBackdrop="bg-ink-900">
      <Div className=" h-full overflow-y-auto pb-[112px]">
        {/* Identity */}
        <Div className={`bg-ink-900 ${tablet ? 'px-8 pb-8' : 'px-5 pb-6'}`} style={{ paddingTop: DEVICE.safeTop + (tablet ? 18 : 10) }}>
          <Div className="flex-row items-center justify-between">
            <P className={`${tablet ? 'text-title-lg' : 'text-title-md'} text-white`}>Profile</P>
            <IconButton size={36} tone="glass" label="Edit" onClick={() => nav.navigate('dr-profile-setup')}>
              <Pencil className="h-[15px] w-[15px]" strokeWidth={2.2} />
            </IconButton>
          </Div>

          <Div className={`${tablet ? 'mt-7 gap-6' : 'mt-5 gap-4'} flex-row items-center`}>
            <DoctorAvatar src={doctor.photo} name={doctor.name} size={tablet ? 112 : 72} ring />
            <Div className="min-w-0 flex-1">
              <Div className="flex-row items-center gap-1.5">
                <P className={`truncate ${tablet ? 'text-title-lg' : 'text-title-sm'} text-white`}>{doctor.name}</P>
                <VerifiedDoctorBadge size={tablet ? 20 : 15} />
              </Div>
              <P className={`mt-0.5 truncate ${tablet ? 'text-body-lg' : 'text-body-sm'} text-white/70`}>{doctor.specialization}</P>
              <P className={`truncate ${tablet ? 'text-body' : 'text-caption'} text-white/45`}>{experienceLabel(doctor.experience) || '—'} experience</P>
            </Div>
          </Div>

          <Btn
            onPress={() => nav.navigate('dr-professional-profile')}
            className={`tap ${tablet ? 'mt-6' : 'mt-4'} flex-row w-full items-center justify-between rounded-tile bg-white/8 px-3.5 py-2.5 ring-1 ring-inset  ring-white/12`}
          >
            <Span className="text-body-sm font-semibold text-white">View public profile</Span>
            <ChevronRight className="h-[16px] w-[16px] text-white/60" />
          </Btn>
        </Div>

        <Div className="gap-5 px-5 pt-5">
          <Div>
            <SectionHeader title="Practice" className="!px-0 pb-2.5" />
            <Group>
              {practice.map((m, i, arr) => (
                <ListRow
                  key={m.label}
                  icon={<m.Icon className="h-[16px] w-[16px]" strokeWidth={2.1} />}
                  title={m.label}
                  subtitle={m.sub}
                  last={i === arr.length - 1}
                  onClick={() => nav.navigate(m.screen)}
                />
              ))}
            </Group>
          </Div>

          <Div>
            <SectionHeader title="Account" className="!px-0 pb-2.5" />
            <Group>
              {account.map((m, i, arr) => (
                <ListRow
                  key={m.label}
                  icon={<m.Icon className="h-[16px] w-[16px]" strokeWidth={2.1} />}
                  title={m.label}
                  subtitle={m.sub}
                  last={i === arr.length - 1}
                  onClick={() => nav.navigate(m.screen)}
                />
              ))}
            </Group>
          </Div>

          <Div className=" flex-col items-center gap-2 pt-1">
            <Logo variant="wordmark" width={54} className="opacity-40" />
            <P className="text-caption text-ink-300">for Doctors · 1.0.0 (build 112)</P>
          </Div>
        </Div>
      </Div>

      <DoctorNav active="profile" />
    </Screen>
  )
}

/* ====================================== 36 — Professional information ==== */

const INFO_LANGUAGES = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada']

export function ProfessionalInfoScreen() {
  const nav = useNav()
  const verified = useVerification((st) => st.status === 'approved')
  const doctor = useDoctor((st) => st.profile)
  const qualifications = useDoctor((st) => st.qualifications)
  const saveProfile = useDoctor((st) => st.saveProfile)
  const saveQualifications = useDoctor((st) => st.saveQualifications)
  const form = useZodForm(LIVE ? professionalInfoLiveSchema : professionalInfoSchema, {
    gender: doctor.gender ? doctor.gender.charAt(0).toUpperCase() + doctor.gender.slice(1) : '',
    specialization: doctor.specialization,
    subSpecialization: doctor.subSpecialization,
    experience: experienceLabel(doctor.experience),
    languages: doctor.languages,
  })
  const { field: languages, fieldState: languagesState } = useController({ control: form.control, name: 'languages' })
  const [qualEditor, setQualEditor] = React.useState<{ index?: number } | null>(null)
  // Live: the server locks qualifications while the application is under review and after approval.
  const qualsEditable = useVerification((st) => !LIVE || st.canSubmit)
  const [savingQuals, setSavingQuals] = React.useState(false)
  // Waits for the server and says why if it refused; the sheet stays open to fix and retry.
  const commitQualifications = async (next: Qualification[]) => {
    setSavingQuals(true)
    try {
      await saveQualifications(next)
    } catch (e) {
      showToast('Couldn’t save your qualifications', 'critical', e instanceof Error ? e.message : undefined)
      return
    } finally {
      setSavingQuals(false)
    }
    setQualEditor(null)
    showToast('Qualifications saved')
  }

  const toggleLanguage = (l: string) =>
    languages.onChange(languages.value.includes(l) ? languages.value.filter((x: string) => x !== l) : [...languages.value, l])

  const save = form.handleSubmit(async (v) => {
    try {
      await saveProfile({ ...v, gender: (v.gender.toLowerCase() || undefined) as DoctorProfile['gender'], experience: parseInt(v.experience, 10) })
    } catch (e) {
      showToast('Couldn’t save', 'critical', e instanceof Error ? e.message : undefined)
      return
    }
    showToast('Saved')
    nav.back()
  })

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Professional information" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        <Card elevation="tile">
          <Div className="mb-3 flex-row items-center justify-between">
            <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Medical registration</P>
            <StatusBadge tone={verified ? 'success' : 'caution'} dot>
              {verified ? 'Verified' : 'Not verified yet'}
            </StatusBadge>
          </Div>
          <Field label="Registration number">
            <Input defaultValue={doctor.regNo} readOnly className="!bg-ink-50" />
          </Field>
          <Div className="mt-3">
            <Field label="Issuing council">
              <Input defaultValue={doctor.council} readOnly className="!bg-ink-50" />
            </Field>
          </Div>
          <P className="mt-2.5 text-caption leading-[17px] text-ink-400">
            Registration details are locked after verification. Contact support to change them.
          </P>
        </Card>

        <Card elevation="tile">
          <P className="mb-3 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Specialization</P>
          <Div className="gap-3">
            {/* Live: the specialty is part of the verified registration (the server ignores it here). */}
            {LIVE ? (
              <ReadOnlyField label="Primary specialization" value={doctor.specialization} hint="From your verified registration. Contact support to change it." />
            ) : (
              <FormSelect control={form.control} name="specialization" label="Primary specialization" options={SPECIALIZATIONS} />
            )}
            <FormSelect control={form.control} name="subSpecialization" label="Sub-specialization" options={subSpecializationsFor(form.watch('specialization'), doctor.subSpecialization)} />
            <FormSelect control={form.control} name="gender" label="Gender" options={[...GENDER_OPTIONS]} />
            <FormSelect control={form.control} name="experience" label="Years of experience" options={EXPERIENCE_OPTIONS} />
          </Div>
        </Card>

        <Card elevation="tile">
          <Div className="mb-3 flex-row items-center justify-between">
            <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Qualifications</P>
            {qualsEditable && (
              <Btn onPress={() => setQualEditor({})} className="tap flex-row items-center gap-1 text-body-sm font-semibold text-brand-600">
                <Plus className="h-[14px] w-[14px]" strokeWidth={2.6} />
                Add
              </Btn>
            )}
          </Div>
          {qualifications.map((q, i) => (
            <Div key={`${q.degree}-${i}`}>
              {i > 0 && <Divider className="my-3" />}
              <Div className="flex-row items-start gap-3">
                <Span className="mt-[6px] h-[6px] w-[6px] shrink-0 rounded-full bg-brand-600" />
                <Div className="min-w-0 flex-1">
                  <P className="text-body-lg font-semibold text-ink-900">{q.degree}</P>
                  <P className="mt-0.5 truncate text-body-sm text-ink-500">{q.org}</P>
                  <P className="mt-1 text-caption tabular-nums text-ink-400">{q.years}</P>
                  {/* Live: the reviewer's reason for rejecting it. */}
                  {q.state === 'rejected' && q.note ? <P className="mt-1.5 text-body-sm leading-[19px] text-critical-600">{q.note}</P> : null}
                </Div>
                {q.state === 'rejected' && <StatusBadge tone="critical">Rejected</StatusBadge>}
                {qualsEditable && (
                  <IconButton size={30} label="Edit" onClick={() => setQualEditor({ index: i })}>
                    <Pencil className="h-[13px] w-[13px] text-ink-400" strokeWidth={2.3} />
                  </IconButton>
                )}
              </Div>
            </Div>
          ))}
          {!qualsEditable && (
            <P className="mt-3 text-caption leading-[17px] text-ink-400">Qualifications are locked while your application is reviewed and after it’s approved. Contact support to change them.</P>
          )}
        </Card>

        <Card elevation="tile">
          <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Languages</P>
          <Div className="flex-row flex-wrap gap-2">
            {INFO_LANGUAGES.map((l) => {
              const on = languages.value.includes(l)
              return (
                <Btn
                  key={l}
                  onPress={() => toggleLanguage(l)}
                  className={`tap h-[38px] rounded-chip px-3.5 text-body-sm font-semibold  ${
                    on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-700 ring-1 ring-inset  ring-ink-200'
                  }`}
                >
                  {l}
                </Btn>
              )
            })}
          </Div>
          {languagesState.error && <P className="mt-2 text-caption text-critical-600">{languagesState.error.message}</P>}
        </Card>
      </Div>

      <StickyBar>
        <Button onClick={save} loading={form.formState.isSubmitting}>Save changes</Button>
      </StickyBar>

      {qualEditor && (
        <QualificationSheet
          initial={qualEditor.index === undefined ? undefined : qualifications[qualEditor.index]}
          onDelete={
            qualEditor.index === undefined || qualifications.length <= 1
              ? undefined
              : () => void commitQualifications(qualifications.filter((_, i) => i !== qualEditor.index))
          }
          saving={savingQuals}
          onSave={(q) => {
            const next = qualEditor.index === undefined ? [...qualifications, q] : qualifications.map((x, i) => (i === qualEditor.index ? q : x))
            void commitQualifications(next)
          }}
          onClose={() => setQualEditor(null)}
        />
      )}
    </Screen>
  )
}

function QualificationSheet({
  initial,
  onSave,
  onDelete,
  onClose,
  saving,
}: {
  initial?: Qualification
  onSave: (q: Qualification) => void
  onDelete?: () => void
  onClose: () => void
  saving?: boolean
}) {
  const form = useZodForm(qualificationSchema, initial ?? { degree: '', org: '', years: '' })
  return (
    <ModalSheet
      visible
      title={initial ? 'Edit qualification' : 'Add qualification'}
      onClose={onClose}
      footer={
        <Div className="flex-row gap-2.5">
          {onDelete && (
            <Button variant="tertiary" className="flex-1 !text-critical-600" onClick={onDelete}>
              Remove
            </Button>
          )}
          <Button className="flex-1" loading={saving} onClick={form.handleSubmit(onSave)}>
            Save
          </Button>
        </Div>
      }
    >
      <Div className="gap-3.5 pb-2">
        <FormInput control={form.control} name="degree" label="Degree" required />
        <FormInput control={form.control} name="org" label="Institution" required />
        <FormInput control={form.control} name="years" label="Years" required hint="e.g. 2009 – 2012" />
      </Div>
    </ModalSheet>
  )
}

/* ============================================= 37 — Consultation fees === */

const MODE_LENGTH: Record<OfferedMode, string> = { clinic: '20 min', video: '15 min' }

function FeeCard({ form, mode }: { form: ReturnType<typeof useZodForm<FeesForm>>; mode: OfferedMode }) {
  const { Icon, full } = MODE[mode]
  const { field: fee, fieldState } = useController({ control: form.control, name: mode })
  const { field: enabled } = useController({ control: form.control, name: `${mode}On` as 'videoOn' })
  const amount = Number(fee.value) || 0
  const commissionPct = useEarnings((st) => st.commissionPct)
  return (
    <Card elevation="tile">
      <Div className="flex-row items-center gap-3">
        <Span className="flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-brand-50">
          <Icon className="h-[17px] w-[17px] text-brand-600" strokeWidth={2.1} />
        </Span>
        <Div className="min-w-0 flex-1">
          <P className="truncate text-title-sm text-ink-900">{full}</P>
          <P className="text-caption text-ink-400">{MODE_LENGTH[mode]}</P>
        </Div>
        <Toggle on={enabled.value} onClick={() => enabled.onChange(!enabled.value)} />
      </Div>

      <Divider className="my-3.5" />

      <Div className="flex-row items-end gap-3">
        <Div className="min-w-0 flex-1">
          <P className="mb-1 text-caption text-ink-400">Patient pays</P>
          <Input
            value={fee.value}
            onChangeText={fee.onChange}
            inputMode="numeric"
            prefix={<Span className="border-r border-ink-200 pr-3 font-semibold text-ink-900">₹</Span>}
            className="!h-[46px]"
          />
        </Div>
        <Div className="shrink-0 pb-1 text-right">
          <P className="text-caption text-ink-400">You receive</P>
          <P className="mt-1 text-title-sm tabular-nums text-vital-700">{rupee(netEarning(amount, commissionPct))}</P>
        </Div>
      </Div>
      {fieldState.error && <P className="mt-2 text-caption text-critical-600">{fieldState.error.message}</P>}

      {!LIVE && <P className="mt-2.5 text-caption text-ink-400">
        Cardiologists in Hyderabad charge {rupee(600)} – {rupee(1200)} for this type.
      </P>}
    </Card>
  )
}

export function FeesScreen() {
  // The doctor's own rate (summary.commissionPct): a commission rule can differ from the 12% default.
  const commissionPct = useEarnings((st) => st.commissionPct)
  const nav = useNav()
  const doctor = useDoctor((st) => st.profile)
  const saveProfile = useDoctor((st) => st.saveProfile)
  const form = useZodForm<FeesForm>(feesSchema, {
    video: String(doctor.fees.video),
    clinic: String(doctor.fees.clinic),
    videoOn: doctor.modesEnabled.video,
    clinicOn: doctor.modesEnabled.clinic,
    freeFollowUp: doctor.freeFollowUp,
  })
  const { field: freeFollowUp } = useController({ control: form.control, name: 'freeFollowUp' })

  const save = form.handleSubmit(async (v) => {
    try {
      await saveProfile({
        // Audio is no longer offered: always saved as off (its old fee is kept, never sent).
        fees: { video: Number(v.video), audio: doctor.fees.audio, clinic: Number(v.clinic) },
        modesEnabled: { video: v.videoOn, audio: false, clinic: v.clinicOn },
        freeFollowUp: v.freeFollowUp,
      })
    } catch (e) {
      // Live: the server's reason (e.g. a fee outside its range), not a silent failure.
      showToast('Couldn’t save fees', 'critical', e instanceof Error ? e.message : undefined)
      return
    }
    showToast('Fees saved')
    nav.back()
  })

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Consultation fees" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        <Banner
          tone="brand"
          icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.2} />}
          title="Fees are set by you"
          body={`KDC+ deducts a ${commissionPct}% platform fee. Changes apply to new bookings only.`}
        />

        {OFFERED_MODES.map((m) => (
          <FeeCard key={m} form={form} mode={m} />
        ))}

        <Card elevation="tile">
          <Div className="flex-row items-center justify-between">
            <Div className="min-w-0 pr-4">
              <P className="text-title-sm text-ink-900">Free follow-up window</P>
              <P className="mt-0.5 text-body-sm leading-[18px] text-ink-500">
                No charge if the patient returns within 7 days for the same complaint.
              </P>
            </Div>
            <Toggle on={freeFollowUp.value} onClick={() => freeFollowUp.onChange(!freeFollowUp.value)} />
          </Div>
        </Card>
      </Div>

      <StickyBar>
        <Button onClick={save} loading={form.formState.isSubmitting}>Save fees</Button>
      </StickyBar>
    </Screen>
  )
}

/* ============================================ 38 — Clinic information === */

/** Inside a phone field: "7/10" while typing, a tick once it has all 10 digits. */
function PhoneCount({ value }: { value: string }) {
  const n = mobileInput(value ?? '').length
  if (!n) return null
  if (n === 10) {
    return (
      <Span className="flex-col h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-vital-600">
        <Check className="h-[12px] w-[12px] text-white" strokeWidth={3.4} />
      </Span>
    )
  }
  return <Span className="shrink-0 text-caption font-semibold tabular-nums text-ink-400">{n}/10</Span>
}

export function ClinicScreen() {
  const nav = useNav()
  const doctor = useDoctor((st) => st.profile)
  const saveProfile = useDoctor((st) => st.saveProfile)
  const form = useZodForm(clinicSchema, {
    clinic: doctor.clinic,
    address: doctor.address,
    city: doctor.city,
    pin: doctor.pin,
    // Shown as the 10 digits it is saved as (an older +91 or 0-prefixed value is tidied).
    clinicPhone: mobileInput(doctor.clinicPhone ?? ''),
    acceptsInPerson: doctor.acceptsInPerson,
  })
  const { field: acceptsInPerson } = useController({ control: form.control, name: 'acceptsInPerson' })
  // Typing a PIN code fills the city when it is still empty (server's Google Maps; quietly skipped when not set up or it fails).
  const typedPin = form.watch('pin')
  React.useEffect(() => {
    if (!LIVE || !/^[1-9]\d{5}$/.test(typedPin ?? '') || form.getValues('city')?.trim()) return
    let live = true
    addressAutofillOn()
      .then((on) => (on ? addressOfPincode(typedPin) : null))
      .then((a) => {
        if (live && a?.city && !form.getValues('city')?.trim()) form.setValue('city', a.city, { shouldValidate: true })
      })
      .catch(() => undefined) // the doctor types the city in
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedPin])
  const save = form.handleSubmit(async (v) => {
    const { acceptsInPerson: inPerson, ...place } = v
    // The address on its own first, so it's kept even when clinic visits can't be switched on yet
    // (the server refuses in-person bookings without an in-clinic fee, and refuses the whole save with it).
    try {
      await saveProfile(place)
    } catch (e) {
      showToast('Couldn’t save your clinic details', 'critical', e instanceof Error ? e.message : undefined)
      return
    }
    if (inPerson !== doctor.acceptsInPerson) {
      try {
        await saveProfile({ acceptsInPerson: inPerson })
      } catch (e) {
        const reason = e instanceof Error ? e.message : ''
        if (inPerson && /fee/i.test(reason)) {
          showToast('Address saved', 'caution', 'Set your in-clinic fee to accept in-person bookings.')
          nav.navigate('dr-fees')
          return
        }
        showToast('Address saved, but in-person bookings weren’t switched on', 'caution', reason || undefined)
        nav.back()
        return
      }
    }
    showToast('Clinic details saved')
    nav.back()
  })
  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Clinic information" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        <Card elevation="tile" padded={false} className="overflow-hidden">
          <Div className="relative h-[128px] bg-[#E8EEF4]">
            <SvgBox viewBox="0 0 360 128" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
              <SvgRect width="360" height="128" fill="#E9EFF5" />
              <SvgRect x="16" y="12" width="88" height="40" rx="6" fill="#DCEBDF" />
              <SvgRect x="258" y="74" width="90" height="48" rx="6" fill="#DCEBDF" />
              {[
                [120, 12, 58, 36],
                [190, 12, 50, 36],
                [16, 66, 76, 38],
                [104, 66, 62, 38],
                [178, 66, 58, 38],
              ].map(([x, y, w, h], i) => (
                <SvgRect key={i} x={x} y={y} width={w} height={h} rx="4" fill="#DFE6ED" />
              ))}
              <SvgG stroke="#FFFFFF" strokeLinecap="round">
                <SvgPath d="M0 60h360" strokeWidth="9" />
                <SvgPath d="M110 0v128" strokeWidth="7" />
                <SvgPath d="M246 0v128" strokeWidth="5" />
              </SvgG>
            </SvgBox>
            <Div className="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2">
              <Span className="flex-col h-[34px] w-[34px] items-center justify-center rounded-full bg-brand-600 shadow-lift ring-[3px] ring-white">
                <Building2 className="h-[16px] w-[16px] text-white" strokeWidth={2.3} />
              </Span>
            </Div>
            <Btn
              onPress={() => Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(doctor.clinic)}`)}
              className="tap absolute bottom-2.5 right-2.5 flex-row items-center gap-1.5 rounded-chip bg-white/92 px-2.5 py-1.5 shadow-tile"
            >
              <Navigation className="h-[12px] w-[12px] text-brand-600" strokeWidth={2.4} />
              <Span className="text-caption font-bold text-ink-800">Directions</Span>
            </Btn>
          </Div>

          <Div className="gap-3 p-4">
            <FormInput control={form.control} name="clinic" label="Hospital / clinic name" />
            <FormTextArea control={form.control} name="address" label="Address" className="min-h-[76px]" />
            <Div className=" grid-cols-2 gap-3">
              <FormInput control={form.control} name="city" label="City" />
              <FormInput control={form.control} name="pin" label="PIN code" inputMode="numeric" />
            </Div>
            <FormInput
              control={form.control}
              name="clinicPhone"
              label="Clinic contact"
              required
              hint="10 digits: a mobile, or a landline with its area code (e.g. 40 2345 6789)."
              placeholder="10-digit number"
              inputMode="numeric"
              keyboardType="number-pad"
              // Digits only, 10 at most; a pasted +91 or leading 0 is dropped.
              transform={mobileInput}
              maxLength={10}
              prefix={<Span className="border-r border-ink-200 pr-3 font-semibold text-ink-900">+91</Span>}
              suffix={<PhoneCount value={form.watch('clinicPhone')} />}
            />
          </Div>
        </Card>

        <Card elevation="tile">
          <Div className="flex-row items-center justify-between">
            <Div className="min-w-0 pr-4">
              <P className="text-title-sm text-ink-900">Accept in-person bookings</P>
              <P className="mt-0.5 text-body-sm text-ink-500">Patients can book a clinic visit</P>
            </Div>
            <Toggle on={acceptsInPerson.value} onClick={() => acceptsInPerson.onChange(!acceptsInPerson.value)} />
          </Div>
        </Card>
      </Div>

      <StickyBar>
        <Button onClick={save} loading={form.formState.isSubmitting}>Save clinic details</Button>
      </StickyBar>
    </Screen>
  )
}

/* ================================================= 39 — Bank details ==== */

export function BankScreen() {
  const nav = useNav()
  const bank = useBank((st) => st.bank)
  const markVerified = useBank((st) => st.markVerified)
  // Live: no account yet, or one operations couldn't verify.
  const hasAccount = useBank((st) => st.hasAccount)
  const failure = useBank((st) => st.failure)
  React.useEffect(() => {
    if (LIVE || bank.status !== 'verifying') return
    // Demo only: the account "clears" shortly after it is saved.
    const t = setTimeout(markVerified, 3000)
    return () => clearTimeout(t)
  }, [bank.status, markVerified])
  const showAccount = !LIVE || hasAccount
  const state = failure ? 'failed' : bank.status
  const badge = { verified: { tone: 'success' as const, label: 'Verified' }, verifying: { tone: 'caution' as const, label: 'Being verified' }, failed: { tone: 'critical' as const, label: 'Not verified' } }[state]

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Bank details" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        {!showAccount ? (
          <Card elevation="tile">
            <Div className="items-center px-2 py-4">
              <Span className="flex-col h-[56px] w-[56px] items-center justify-center rounded-[16px] bg-brand-50">
                <Landmark className="h-[24px] w-[24px] text-brand-600" strokeWidth={2.1} />
              </Span>
              <P className="mt-3 text-center text-title-sm text-ink-900">Add your bank account</P>
              <P className="mt-1 text-center text-body-sm leading-[19px] text-ink-500">
                Your consultation earnings are paid into this account. Our finance team verifies it once, usually within 1–2 working days.
              </P>
            </Div>
          </Card>
        ) : (
          <Card elevation="tile">
            <Div className="mb-3 flex-row items-center justify-between">
              <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Settlement account</P>
              <StatusBadge tone={badge.tone} dot>
                {badge.label}
              </StatusBadge>
            </Div>
            <Div className="flex-row items-center gap-3.5">
              <Span className="flex-col h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[13px] bg-ink-50">
                <Landmark className="h-[19px] w-[19px] text-ink-600" strokeWidth={2.1} />
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="truncate text-title-sm text-ink-900">{bank.name || bank.ifsc}</P>
                <P className="truncate text-body-sm tabular-nums text-ink-500">{bank.account}</P>
              </Div>
            </Div>
            <Divider className="my-3.5" />
            <KeyValue label="Account holder" value={bank.holder} />
            <KeyValue label="IFSC" value={bank.ifsc} />
            {bank.branch ? <KeyValue label="Branch" value={bank.branch} /> : null}
            <KeyValue label="Account type" value={bank.type} />
            <KeyValue label="PAN" value={bank.pan} />
          </Card>
        )}

        {showAccount && state === 'verifying' ? (
          <Banner
            tone="caution"
            icon={<Clock className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title="Being verified"
            body="Our finance team checks the account, usually within 1–2 working days. You’ll get a notification, and payouts start once it’s verified."
          />
        ) : null}
        {showAccount && state === 'verified' ? (
          <Banner tone="success" icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.2} />} title="Payouts go to this account" body="Your earnings are settled here on each payout cycle." />
        ) : null}
        {failure ? <Banner tone="critical" title="We couldn’t verify this account" body={`${failure} Please add the account again with the correct details.`} /> : null}

        <Card elevation="tile">
          <P className="mb-3 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Tax</P>
          <KeyValue label="TDS section" value="194J: professional fees" />
          <KeyValue label="TDS rate" value="10% (with a valid PAN)" />
          <P className="mt-2 text-caption leading-[17px] text-ink-400">Tax deducted is shown on each payout. Form 16A is issued every quarter by email.</P>
        </Card>

        <P className="px-1 text-caption leading-[17px] text-ink-400">
          Bank details are stored encrypted and always shown masked. KDC+ never asks for your password, OTP or card details.
        </P>
      </Div>

      <StickyBar>
        <Button onClick={() => nav.navigate('dr-bank-edit')}>{showAccount ? 'Change bank account' : 'Add bank account'}</Button>
      </StickyBar>
    </Screen>
  )
}

/* ==================================================== 40 — Settings ===== */

const LEGAL_TEXT: Record<string, string> = {
  'Practitioner agreement': 'Sets out the terms under which you consult through KDC+, including fees, the {fee}% platform fee and your clinical responsibilities.',
  'Telemedicine guidelines': 'Telemedicine Practice Guidelines issued by the Ministry of Health and Family Welfare, 2020.',
}
const SIGNED_IN_DEVICES = [
  { name: 'iPhone Air', detail: 'This device · Active now' },
  { name: 'iPad', detail: 'Hyderabad · 2 days ago' },
]
const ACCESS_LOG = [
  { who: 'Rahul Sharma', when: 'Today, 11:12 AM', what: 'Patient record' },
  { who: 'Meera Pillai', when: 'Today, 9:40 AM', what: 'Prescription' },
  { who: 'Sunita Rao', when: 'Yesterday, 6:05 PM', what: 'Diagnostic report' },
]

/** Live: the account's signed-in devices, loaded when the sheet opens; others can be signed out. */
function useLiveDevices(open: boolean) {
  const [list, setList] = React.useState<SignedInDevice[]>([])
  const [state, setState] = React.useState<'idle' | 'loading' | 'error'>('idle')
  const [busy, setBusy] = React.useState<number | null>(null)
  React.useEffect(() => {
    if (!LIVE || !open) return
    let alive = true
    setState('loading')
    listDevices().then(
      (rows) => {
        if (!alive) return
        setList(rows)
        setState('idle')
      },
      () => alive && setState('error'),
    )
    return () => {
      alive = false
    }
  }, [open])
  const signOut = async (id: number) => {
    setBusy(id)
    try {
      await signOutDevice(id)
      setList((l) => l.filter((d) => d.id !== id))
      showToast('Signed out of that device')
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Couldn’t sign out that device', 'critical')
    } finally {
      setBusy(null)
    }
  }
  return { list, state, busy, signOut }
}

type SettingsPanel = null | 'password' | 'devices' | 'log' | 'language' | 'deactivate' | { legal: string } | 'logout'

export function SettingsScreen() {
  const nav = useNav()
  const logout = useSession((st) => st.logout)
  const resetSelection = useSelection((st) => st.reset)
  const [panel, setPanel] = React.useState<SettingsPanel>(null)
  const [deactivating, setDeactivating] = React.useState(false)
  // The doctor's own platform fee (a commission rule can differ from the default).
  const feePct = useEarnings((st) => st.commissionPct)
  const devices = useLiveDevices(panel === 'devices')

  const signOut = () => {
    logout()
    resetSelection()
    nav.resetTo('dr-login')
  }
  const deactivate = async () => {
    setDeactivating(true)
    try {
      await services.auth.deactivate()
    } catch (e) {
      setDeactivating(false)
      showToast(e instanceof Error ? e.message : 'Couldn’t deactivate your account', 'critical')
      return
    }
    setDeactivating(false)
    setPanel(null)
    signOut()
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Settings" />

      <Div className="flex-1 gap-5 px-5 pb-[40px] pt-4">
        <Div>
          <SectionHeader title="Notifications" className="!px-0 pb-2.5" />
          <Group>
            <SettingToggle setting="apptBooked" label="New appointment booked" />
            <SettingToggle setting="patientWaiting" label="Patient waiting in room" sub="Always on during duty hours" />
            <SettingToggle setting="apptCancelled" label="Appointment cancelled" />
            <SettingToggle setting="reportUploaded" label="Report uploaded for review" />
            <SettingToggle setting="payoutCredited" label="Payout credited" />
            <SettingToggle setting="productUpdates" label="Product updates" last />
          </Group>
        </Div>

        <Div>
          <SectionHeader title="Security" className="!px-0 pb-2.5" />
          <Group>
            <ListRow icon={<KeyRound className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Change password" onClick={() => setPanel('password')} />
            <ListRow icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Signed-in devices" subtitle={LIVE ? 'Where you’re signed in' : '2 active'} last={LIVE} onClick={() => setPanel('devices')} />
            {/* Live: no doctor-side access log on the server yet, so no demo one either. */}
            {!LIVE && <ListRow icon={<FileText className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Patient data access log" subtitle="Last 90 days" last onClick={() => setPanel('log')} />}
          </Group>
        </Div>


        <Div>
          <SectionHeader title="Legal" className="!px-0 pb-2.5" />
          <Group>
            <ListRow icon={<FileCheck className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Practitioner agreement" onClick={() => setPanel({ legal: 'Practitioner agreement' })} />
            <ListRow icon={<FileText className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Terms & Conditions" onClick={() => openLegal('terms')} />
            <ListRow icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Privacy Policy" onClick={() => openLegal('privacy')} />
            <ListRow icon={<FileText className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Cancellation & Refund Policy" onClick={() => openLegal('refund')} />
            <ListRow icon={<FileText className="h-[16px] w-[16px]" strokeWidth={2.1} />} title="Telemedicine guidelines" subtitle="MoHFW, 2020" last onClick={() => setPanel({ legal: 'Telemedicine guidelines' })} />
          </Group>
        </Div>

        <Div>
          <Group>
            <ListRow
              icon={<LogOut className="h-[16px] w-[16px]" strokeWidth={2.1} />}
              title="Log out"
              danger
              trailing={<Span />}
              onClick={() => setPanel('logout')}
            />
            <ListRow
              icon={<Trash2 className="h-[16px] w-[16px]" strokeWidth={2.1} />}
              title="Deactivate account"
              subtitle="Stops new bookings immediately"
              danger
              trailing={<Span />}
              last
              onClick={() => setPanel('deactivate')}
            />
          </Group>
        </Div>

        <Div className=" flex-col items-center gap-2 pb-2">
          <Logo variant="wordmark" width={54} className="opacity-40" />
          <P className="text-caption text-ink-300">for Doctors · 1.0.0 (build 112)</P>
        </Div>
      </Div>

      {panel === 'password' && <ChangePasswordSheet onClose={() => setPanel(null)} />}

      <ModalSheet visible={panel === 'devices'} title="Signed-in devices" onClose={() => setPanel(null)}>
        {LIVE ? (
          <Div className="gap-2 pb-2">
            {devices.state === 'loading' && <P className="text-body text-ink-500">Loading…</P>}
            {devices.state === 'error' && <P className="text-body text-critical-600">Couldn’t load your devices. Close and try again.</P>}
            {devices.list.map((d) => (
              <Div key={d.id} className="flex-row items-center gap-3 py-1.5">
                <Div className="min-w-0 flex-1">
                  <P className="truncate text-body font-semibold text-ink-900">{d.name}</P>
                  <P className="text-caption text-ink-500">{d.detail}</P>
                </Div>
                {!d.current && (
                  <Button variant="text" size="sm" block={false} loading={devices.busy === d.id} onClick={() => devices.signOut(d.id)}>
                    Sign out
                  </Button>
                )}
              </Div>
            ))}
          </Div>
        ) : (
          <Div className="gap-2 pb-2">
            {SIGNED_IN_DEVICES.map((d) => (
              <KeyValue key={d.name} label={d.name} value={d.detail} />
            ))}
          </Div>
        )}
      </ModalSheet>

      <ModalSheet visible={panel === 'log'} title="Patient data access log" subtitle="Last 90 days" onClose={() => setPanel(null)}>
        <Div className="gap-2 pb-2">
          {ACCESS_LOG.map((l) => (
            <KeyValue key={l.when} label={`${l.who} · ${l.what}`} value={l.when} />
          ))}
        </Div>
      </ModalSheet>


      <ModalSheet
        visible={panel !== null && typeof panel === 'object'}
        title={panel !== null && typeof panel === 'object' ? panel.legal : ''}
        onClose={() => setPanel(null)}
      >
        <P className="pb-2 text-body leading-[22px] text-ink-600">{panel !== null && typeof panel === 'object' ? LEGAL_TEXT[panel.legal].replace('{fee}', String(feePct)) : ''}</P>
      </ModalSheet>

      <ModalSheet
        visible={panel === 'logout'}
        title="Log out of KDC+?"
        onClose={() => setPanel(null)}
        footer={
          <Div className="flex-row gap-2.5">
            <Button variant="tertiary" className="flex-1" onClick={() => setPanel(null)}>
              Stay signed in
            </Button>
            <Button variant="danger" className="flex-1" onClick={signOut}>
              Log out
            </Button>
          </Div>
        }
      >
        <P className="pb-2 text-body leading-[22px] text-ink-600">Patient details are cleared from this device. Sign in again with your password and an SMS code.</P>
      </ModalSheet>
      <ModalSheet
        visible={panel === 'deactivate'}
        title="Deactivate your account?"
        onClose={() => setPanel(null)}
        footer={
          <Div className="flex-row gap-2.5">
            <Button variant="tertiary" className="flex-1" onClick={() => setPanel(null)}>
              Keep account
            </Button>
            <Button variant="danger" className="flex-1" loading={deactivating} onClick={deactivate}>
              Deactivate
            </Button>
          </Div>
        }
      >
        <P className="pb-2 text-body leading-[22px] text-ink-600">New bookings stop immediately. Existing appointments and patient records are not deleted.</P>
      </ModalSheet>
    </Screen>
  )
}

function ChangePasswordSheet({ onClose }: { onClose: () => void }) {
  const form = useZodForm(passwordSchema, { current: '', next: '', confirm: '' })
  const submit = form.handleSubmit(async (v) => {
    try {
      await services.auth.changePassword(v.current, v.next)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Couldn’t change your password'
      // A wrong current password (or a new one the server refuses) shows on that field.
      const field = e instanceof ServiceError && e.field === 'newPassword' ? 'next' : 'current'
      form.setError(field, { message })
      return
    }
    showToast('Password changed')
    onClose()
  })
  return (
    <ModalSheet
      visible
      title="Change password"
      onClose={onClose}
      footer={
        <Button onClick={submit} loading={form.formState.isSubmitting}>
          Update password
        </Button>
      }
    >
      <Div className="gap-3.5 pb-2">
        <FormInput control={form.control} name="current" label="Current password" required type="password" />
        <FormInput control={form.control} name="next" label="New password" required type="password" />
        <FormInput control={form.control} name="confirm" label="Confirm new password" required type="password" />
      </Div>
    </ModalSheet>
  )
}

function SettingToggle({
  setting,
  label,
  sub,
  last,
  icon,
}: {
  setting: Exclude<keyof SettingsState, 'language'>
  label: string
  sub?: string
  last?: boolean
  icon?: React.ReactNode
}) {
  const on = useSettings((st) => st[setting])
  const toggle = useSettings((st) => st.toggle)
  return (
    <Div className={`flex-row items-center gap-3.5 bg-white px-4 py-[13px] ${last ? '' : 'border-b-[0.5px] border-ink-900/10'}`}>
      {icon && (
        <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-brand-50 text-brand-600">
          {icon}
        </Span>
      )}
      <Div className="min-w-0 flex-1">
        <P className="truncate text-body-lg text-ink-900">{label}</P>
        {sub && <P className="mt-[1px] truncate text-body-sm text-ink-400">{sub}</P>}
      </Div>
      <Toggle on={on} onClick={() => toggle(setting)} />
    </Div>
  )
}

/* ================================================= 41 — Doctor support == */

const FAQS = [
  { q: 'When are consultation fees settled?', a: 'Fees clear 48 hours after the consultation and settle every Wednesday, after the {fee}% platform fee and TDS.' },
  { q: 'A patient did not join — am I still paid?', a: 'Yes. Mark the appointment as a no-show after 10 minutes; the patient\'s fee is released to your next settlement per your agreement.' },
  { q: 'How do I change my registered council details?', a: 'Council details are locked after verification. Contact verification support with your updated certificate.' },
  { q: 'Can I consult outside my listed availability?', a: 'Yes, by adding a session on the Edit schedule screen. Patients only see open slots within your sessions.' },
]

/** Live: the help centre's topics and answers for doctors, from the server (none shown until they load). */
function useLiveHelp() {
  const [help, setHelp] = React.useState<{ topics: HelpTopic[]; faqs: HelpAnswer[]; state: 'loading' | 'idle' | 'error' }>({ topics: [], faqs: [], state: LIVE ? 'loading' : 'idle' })
  React.useEffect(() => {
    if (!LIVE) return
    let alive = true
    loadHelp().then(
      (h) => alive && setHelp({ ...h, state: 'idle' }),
      () => alive && setHelp((x) => ({ ...x, state: 'error' })),
    )
    return () => {
      alive = false
    }
  }, [])
  return help
}

/** Live: what the ticket screen shows when the ticket isn't loaded (none yet, or after sign-out). */
const NO_TICKET: SupportTicket = { id: '', subject: '', status: 'open', priority: '', created: '', updated: '', thread: [] }

const TICKET_STATUS = { open: 'Open', 'in-progress': 'In progress', resolved: 'Resolved' } as const

export function SupportScreen() {
  const nav = useNav()
  // Live: tickets belong to an account. Before signing in, support is reached by phone.
  const signedIn = useSession((st) => !LIVE || Boolean(st.token))
  const tickets = useSupport((st) => st.tickets)
  const select = useSelection((st) => st.select)
  const [query, setQuery] = React.useState('')
  const [creating, setCreating] = React.useState<null | { subject: string }>(null)
  const [faq, setFaq] = React.useState<(typeof FAQS)[number] | null>(null)
  const feePct = useEarnings((st) => st.commissionPct)
  const needle = query.trim().toLowerCase()
  // Live: topics and answers are the server's (the demo's are the blueprint's); a topic narrows the answers.
  const help = useLiveHelp()
  const [topic, setTopic] = React.useState<string | null>(null)
  const topicRows = LIVE
    ? help.topics.map((t) => ({ id: t.title, title: t.title, body: `${t.articles} answer${t.articles === 1 ? '' : 's'}`, articles: 0 }))
    : supportTopics
  const topics = topicRows.filter((t) => !needle || t.title.toLowerCase().includes(needle) || t.body.toLowerCase().includes(needle))
  const faqSource = LIVE ? help.faqs.filter((f) => !topic || f.topic === topic) : FAQS
  const faqs = faqSource.filter((f) => !needle || f.q.toLowerCase().includes(needle) || f.a.toLowerCase().includes(needle))
  const ticket = tickets[0]
  const openTicket = (id: string) => {
    select({ ticketId: id })
    nav.navigate('dr-ticket')
  }
  return (
    <Screen background="bg-canvas" padBottom={false}>
      <Div
        className="sticky z-30 bg-white"
        style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop, top: -DEVICE.safeTop }}
      >
        <ScreenHeader embedded title="Support" border={false} />
        <Div className="px-5 pb-1">
          <SearchInput placeholder="Describe the issue" value={query} onChange={setQuery} />
        </Div>
      </Div>

      <Div className="flex-1 px-5 pb-[140px] pt-4">
        <P className="text-title-md text-ink-900">How can we help?</P>
        <P className="mt-1 text-body text-ink-500">Priority support for practising clinicians, 24 × 7.</P>

        {/* Open ticket surfaces first (live: a new doctor has none) */}
        {tickets.map((t) => <Btn
          key={t.id}
          onPress={() => openTicket(t.id)}
          className="tap mt-4 flex-row w-full items-center gap-3.5 rounded-tile bg-white p-4 text-left shadow-tile ring-[1.5px] ring-inset  ring-brand-200"
        >
          <Span className="flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-brand-50">
            <MessageSquare className="h-[17px] w-[17px] text-brand-600" strokeWidth={2.1} />
          </Span>
          <Div className="min-w-0 flex-1">
            <P className="truncate text-body-lg font-semibold text-ink-900">{t.subject}</P>
            <P className="truncate text-caption tabular-nums text-ink-400">
              {t.id} · updated {LIVE ? t.updated : (t.updated.split(',')[1] ?? t.updated)}
            </P>
          </Div>
          <StatusBadge tone={t.status === 'resolved' ? 'success' : 'brand'} dot>
            {TICKET_STATUS[t.status]}
          </StatusBadge>
        </Btn>)}

        <Div className="mt-5">
          <SectionHeader title="Browse topics" className="!px-0 pb-2.5" />
          <Group>
            {topics.map((t, i, arr) => (
              <ListRow
                key={t.id}
                title={t.title}
                subtitle={t.body}
                trailing={
                  <Span className="flex-row items-center gap-2">
                    {/* Live: there's no help-article library behind these topics (they open a ticket), so no counts. */}
                    {!LIVE && <Span className="text-caption text-ink-400">{t.articles}</Span>}
                    <ChevronRight className="h-[17px] w-[17px] text-ink-300" />
                  </Span>
                }
                last={i === arr.length - 1}
                onClick={() => (LIVE ? setTopic((cur) => (cur === t.title ? null : t.title)) : setCreating({ subject: `${t.title}: ` }))}
              />
            ))}
          </Group>
          {LIVE && help.state === 'loading' && <P className="py-3 text-center text-body text-ink-400">Loading help topics…</P>}
          {LIVE && help.state === 'error' && <P className="py-3 text-center text-body text-critical-600">Couldn’t load help topics. Go back and open Support again, or {signedIn ? 'create a ticket' : 'call support'}.</P>}
          {topics.length === 0 && help.state === 'idle' && <P className="py-3 text-center text-body text-ink-400">No matching topics.</P>}
        </Div>

        <Div className="mt-5">
          <SectionHeader title={LIVE && topic ? `Common questions · ${topic}` : 'Common questions'} className="!px-0 pb-2.5" />
          <Group>
            {faqs.map((f, i, arr) => (
              <ListRow key={f.q} title={<Span className="text-body">{f.q}</Span>} last={i === arr.length - 1} onClick={() => setFaq(f)} />
            ))}
          </Group>
        </Div>
      </Div>

      <StickyBar>
        {!signedIn ? (
          <Button onClick={() => Linking.openURL('tel:+914023607777')} icon={<Phone className="h-[18px] w-[18px]" strokeWidth={2.2} />}>
            Call support
          </Button>
        ) : <Div className="flex-row gap-2.5">
          <Button
            variant="tertiary"
            block={false}
            className="w-[56px] !px-0"
            aria-label="Call support"
            onClick={() => Linking.openURL('tel:+914023607777')}
          >
            <Phone className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </Button>
          <Button
            variant="tertiary"
            block={false}
            className="w-[56px] !px-0"
            aria-label="Chat with support"
            onClick={() => (ticket ? openTicket(ticket.id) : setCreating({ subject: '' }))}
          >
            <MessageSquare className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </Button>
          <Button className="flex-1" onClick={() => setCreating({ subject: '' })}>
            Create a ticket
          </Button>
        </Div>}
      </StickyBar>

      {creating && <CreateTicketSheet subject={creating.subject} category={defaultCategory(nav.from, topic)} onClose={() => setCreating(null)} onCreated={openTicket} />}

      <ModalSheet visible={faq !== null} title={faq?.q ?? ''} onClose={() => setFaq(null)}>
        <P className="pb-2 text-body leading-[22px] text-ink-600">{faq?.a.replace('{fee}', String(feePct))}</P>
      </ModalSheet>
    </Screen>
  )
}

/** The ticket topic to start with, from where Support was opened (or the help topic chosen). */
function defaultCategory(from: string | undefined, topic: string | null): TicketCategory {
  const known = TICKET_CATEGORIES.find((c) => c === topic)
  if (known) return known
  if (from === 'dr-verification') return 'Verification'
  if (from === 'dr-earnings' || from === 'dr-payout' || from?.startsWith('dr-st-pay')) return 'Payments & Payouts'
  if (from === 'dr-home') return 'Account & Privacy'
  return 'Other'
}

function CreateTicketSheet({ subject, category, onClose, onCreated }: { subject: string; category: TicketCategory; onClose: () => void; onCreated: (id: string) => void }) {
  const create = useSupport((st) => st.create)
  const form = useZodForm(ticketSchema, { category, subject, description: '' })
  const submit = form.handleSubmit(async (v) => {
    let id: string
    try {
      id = await create(v.subject, v.description, v.category as TicketCategory)
    } catch (e) {
      showToast('Couldn’t create the ticket', 'critical', e instanceof Error ? e.message : undefined)
      return
    }
    onClose()
    onCreated(id)
  })
  return (
    <ModalSheet
      visible
      title="Create a ticket"
      subtitle="Priority support for practising clinicians"
      onClose={onClose}
      footer={
        <Button onClick={submit} loading={form.formState.isSubmitting}>
          Submit ticket
        </Button>
      }
    >
      <Div className="gap-3.5 pb-2">
        <FormSelect control={form.control} name="category" label="Topic" required options={[...TICKET_CATEGORIES]} />
        <FormInput control={form.control} name="subject" label="Subject" required />
        <FormTextArea control={form.control} name="description" label="What happened?" required className="min-h-[110px]" />
      </Div>
    </ModalSheet>
  )
}

/* ================================================= 42 — Support ticket == */

export function TicketScreen() {
  const tickets = useSupport((st) => st.tickets)
  const ticketId = useSelection((st) => st.ticketId)
  const reply = useSupport((st) => st.reply)
  // Live: only the ticket that was opened, never another one.
  const t = tickets.find((x) => x.id === ticketId) ?? (LIVE ? undefined : tickets[0]) ?? NO_TICKET
  const [draft, setDraft] = React.useState('')
  const [sending, setSending] = React.useState(false)
  // Live: support's latest reply, whatever was loaded before.
  const [failed, setFailed] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!LIVE || !ticketId) return
    setFailed(null)
    loadTicket(ticketId).catch((e: unknown) => setFailed(e instanceof Error ? e.message : 'Couldn’t load the ticket'))
  }, [ticketId])

  const send = async () => {
    const text = draft.trim()
    if (!text || sending || !t.id) return
    setSending(true)
    try {
      await reply(t.id, text)
      setDraft('')
    } catch (e) {
      showToast('Couldn’t send your message', 'critical', e instanceof Error ? e.message : undefined)
    } finally {
      setSending(false)
    }
  }
  const attach = async () => {
    if (!t.id) return
    const res = await pickDocument()
    if (res.status === 'picked') {
      setSending(true)
      try {
        // Live: the file itself goes to support, not just its name.
        if (LIVE) await attachToTicket(t.id, res.file)
        else await reply(t.id, `Attached ${res.file.name}`)
      } catch (e) {
        showToast('Couldn’t attach the file', 'critical', e instanceof Error ? e.message : undefined)
      } finally {
        setSending(false)
      }
    }
    else if (res.status === 'denied') showToast('Photo access is off', 'critical', 'Allow access in Settings to attach a file.')
    else if (res.status === 'error') showToast('Could not open the photo', 'critical', res.message)
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title={t.id || ticketId || ''} subtitle="Support ticket" />

      <Div className="flex-1 px-5 pb-[130px] pt-4">
        {failed && <P className="mb-3 text-center text-body text-critical-600">Couldn’t load the latest replies. {failed}</P>}
        {LIVE && !t.id && !failed && <P className="mb-3 text-center text-body text-ink-400">Loading the ticket…</P>}
        {t.id ? <Card elevation="tile" className="mb-4">
          <Div className="flex-row items-start justify-between gap-3">
            <P className="min-w-0 flex-1 text-title-sm leading-[21px] text-ink-900">{t.subject}</P>
            <StatusBadge tone="brand" dot>
              {TICKET_STATUS[t.status]}
            </StatusBadge>
          </Div>
          <Divider className="my-3" />
          <KeyValue label="Priority" value={t.priority} tone={/^(urgent|high)$/i.test(t.priority) ? 'critical' : undefined} />
          <KeyValue label="Created" value={t.created} />
          <KeyValue label="Last update" value={t.updated} />
        </Card> : null}

        <P className="mb-3 text-caption font-bold uppercase tracking-[.08em] text-ink-400">Conversation</P>

        <Div className="gap-3">
          {t.thread.map((m, i) => {
            const mine = m.from === 'doctor'
            return (
              <Div key={i} className={`flex-row ${mine ? 'justify-end' : 'justify-start'}`}>
                <Div className={`max-w-[84%] ${mine ? 'items-end' : 'items-start'}  flex-col`}>
                  {!mine && <P className="mb-1 px-1 text-caption font-semibold text-ink-500">{m.name}</P>}
                  <Div
                    className={`rounded-tile px-3.5 py-3 ${
                      mine ? 'bg-brand-600 text-white' : 'bg-white text-ink-800 shadow-tile'
                    }`}
                  >
                    <P className="text-body leading-[21px]">{m.text}</P>
                    {m.attachments?.map((fileId, n, all) => (
                      <Btn
                        key={fileId}
                        onPress={() => void openFile(`me/support-tickets/${encodeURIComponent(t.id)}/attachments/${fileId}`, 'Attachment')}
                        className="tap mt-2 flex-row items-center gap-1.5"
                      >
                        <Paperclip className={`h-[14px] w-[14px] ${mine ? 'text-white' : 'text-brand-600'}`} strokeWidth={2.2} />
                        <P className={`text-body-sm font-semibold ${mine ? 'text-white' : 'text-brand-600'}`}>Open attachment{all.length > 1 ? ` ${n + 1}` : ''}</P>
                      </Btn>
                    ))}
                  </Div>
                  <P className="mt-1 px-1 text-caption tabular-nums text-ink-400">{m.at}</P>
                </Div>
              </Div>
            )
          })}
        </Div>

        {/* Demo only: the blueprint's resolution note (live tickets show the real replies above). */}
        {!LIVE && t.status === 'in-progress' && (
          <Div className="mt-5 flex-row items-center gap-2.5 rounded-tile bg-vital-50 p-3.5">
            <Check className="h-[16px] w-[16px] shrink-0 text-vital-600" strokeWidth={2.6} />
            <P className="min-w-0 flex-1 text-body-sm leading-[18px] text-vital-700">
              {rupee(800)} refunded to your October settlement for the affected consultation.
            </P>
          </Div>
        )}
      </Div>

      <StickyBar aboveKeyboard>
        <Div className="flex-row items-center gap-2.5">
          <IconButton size={44} label="Attach" onClick={attach}>
            <Paperclip className="h-[17px] w-[17px] text-ink-500" strokeWidth={2.2} />
          </IconButton>
          <Div className="min-w-0 flex-1">
            <Input placeholder="Reply to support" value={draft} onChangeText={setDraft} className="!h-[44px]" />
          </Div>
          <IconButton size={44} tone="brand" label="Send" onClick={send}>
            <Send className="h-[17px] w-[17px]" strokeWidth={2.2} />
          </IconButton>
        </Div>
      </StickyBar>
    </Screen>
  )
}

/* ============================================ 39b — Update bank details == */

/** IFSC bank codes the app can name straight away (the server knows the same list). */
const IFSC_BANKS: Record<string, string> = {
  SBIN: 'State Bank of India', HDFC: 'HDFC Bank', ICIC: 'ICICI Bank', UTIB: 'Axis Bank', KKBK: 'Kotak Mahindra Bank',
  PUNB: 'Punjab National Bank', BARB: 'Bank of Baroda', CNRB: 'Canara Bank', UBIN: 'Union Bank of India', IDIB: 'Indian Bank',
  BKID: 'Bank of India', IOBA: 'Indian Overseas Bank', YESB: 'Yes Bank', INDB: 'IndusInd Bank', IDFB: 'IDFC FIRST Bank',
  FDRL: 'Federal Bank', MAHB: 'Bank of Maharashtra', CBIN: 'Central Bank of India', UCBA: 'UCO Bank', KARB: 'Karnataka Bank',
}

export function BankEditScreen() {
  const nav = useNav()
  const bank = useBank((st) => st.bank)
  const hasAccount = useBank((st) => st.hasAccount)
  const approved = useVerification((st) => st.status === 'approved')
  const form = useZodForm<BankForm>(bankSchema, {
    holder: bank.holder,
    accountNumber: '',
    confirmAccountNumber: '',
    ifsc: '',
    type: bank.type || 'Savings',
  })
  const panForm = useZodForm(panSchema, { pan: '' })
  const { field: type } = useController({ control: form.control, name: 'type' })
  const [saving, setSaving] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const ifsc = form.watch('ifsc') ?? ''
  const bankName = ifsc.length >= 4 ? IFSC_BANKS[ifsc.slice(0, 4)] : undefined

  /* One page: account, then PAN; both checked before anything is sent. */
  const save = async () => {
    setSubmitError(null)
    const [okBank, okPan] = await Promise.all([form.trigger(), panForm.trigger()])
    if (!okBank || !okPan) return
    const { holder, accountNumber, ifsc: code, type: kind } = form.getValues()
    setSaving(true)
    try {
      const result = await saveBankDetails({ holder: holder.trim(), accountNumber, ifsc: code, type: kind, pan: panForm.getValues('pan') })
      showToast('Bank details submitted', 'success', 'Our finance team will verify them, usually within 1–2 working days.')
      if (result === 'name-mismatch') nav.navigate('dr-st-payout-failed', { replace: true })
      // Still registering: back to Home's checklist for the next step.
      else if (!approved) nav.back()
      else nav.navigate('dr-bank', { replace: true })
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Could not save these details. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title={hasAccount ? 'Change bank account' : 'Add bank account'} />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        {hasAccount && (
          <Banner
            tone="caution"
            icon={<Lock className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title="Payouts pause until the new account is verified"
            body="The new account replaces the current one. Our finance team verifies it, usually within 1–2 working days."
          />
        )}

        <Card elevation="tile">
          <Div className="mb-3 flex-row items-center gap-2">
            <Landmark className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
            <P className="text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Bank account</P>
          </Div>
          <Div className="gap-3.5">
            <FormInput control={form.control} name="holder" label="Account holder name" required hint="Exactly as on your bank account and PAN." />
            <FormInput control={form.control} name="accountNumber" label="Account number" required placeholder="9 to 18 digits" inputMode="numeric" keyboardType="number-pad" maxLength={18} secureTextEntry transform={digits} />
            <FormInput control={form.control} name="confirmAccountNumber" label="Re-enter account number" required placeholder="Type it again to confirm" inputMode="numeric" keyboardType="number-pad" maxLength={18} transform={digits} />
            <Div>
              <FormInput
                control={form.control}
                name="ifsc"
                label="IFSC"
                required
                hint="11 characters, on your cheque book or passbook, e.g. HDFC0001204"
                placeholder="HDFC0001204"
                autoCapitalize="characters"
                maxLength={11}
                transform={(v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '')}
              />
              {bankName ? (
                <Div className="mt-1.5 flex-row items-center gap-1.5">
                  <Check className="h-[13px] w-[13px] text-vital-600" strokeWidth={3} />
                  <P className="text-caption font-semibold text-vital-700">{bankName}</P>
                </Div>
              ) : null}
            </Div>
            <Div>
              <P className="mb-2 text-body-sm font-semibold text-ink-600">Account type</P>
              <Div className="flex-row gap-2">
                {ACCOUNT_TYPES.map((t) => (
                  <Btn
                    key={t}
                    onPress={() => type.onChange(t)}
                    accessibilityLabel={`${t} account${type.value === t ? ', selected' : ''}`}
                    className={`tap h-[44px] flex-1 items-center justify-center rounded-ctl ${type.value === t ? 'bg-brand-600' : 'bg-white ring-1 ring-inset ring-ink-200'}`}
                  >
                    <Span className={`text-body-sm font-bold ${type.value === t ? 'text-white' : 'text-ink-700'}`}>{t}</Span>
                  </Btn>
                ))}
              </Div>
            </Div>
          </Div>
        </Card>

        <Card elevation="tile">
          <Div className="mb-3 flex-row items-center gap-2">
            <FileText className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
            <P className="text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Tax (PAN)</P>
          </Div>
          <FormInput
            control={panForm.control}
            name="pan"
            label="PAN"
            required
            hint="For TDS under Section 194J. The name on it must match the account holder."
            placeholder="ABCDE1234F"
            autoCapitalize="characters"
            maxLength={10}
            transform={(v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '')}
          />
        </Card>

        {submitError && <Banner tone="critical" icon={<CircleAlert className="h-[16px] w-[16px]" strokeWidth={2.2} />} title="Couldn’t save" body={submitError} />}

        <P className="px-1 text-caption leading-[17px] text-ink-400">
          Bank details are stored encrypted and always shown masked. KDC+ never asks for your password, OTP or card details.
        </P>
      </Div>

      <StickyBar>
        <Button onClick={() => void save()} loading={saving} icon={<ShieldCheck className="h-[17px] w-[17px]" strokeWidth={2.3} />}>
          Submit for verification
        </Button>
      </StickyBar>
    </Screen>
  )
}
