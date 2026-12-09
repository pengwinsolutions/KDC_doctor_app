import { Btn, Div, P, Span } from '../components/primitives/index'
import React from 'react'
import { useLiveRefresh } from '../hooks/useLiveRefresh'
import { refreshHome } from '../services/live/refresh'
import {
  Bell,
  CalendarDays,
  Users,
  CalendarClock,
  Play,
  ArrowRight,
  Droplet,
  AlertTriangle,
  Clock,
  ChevronRight,
} from '../components/primitives/icons'
import { Screen, DEVICE } from '../components/ui/Screen'
import { Logo } from '../components/ui/Logo'
import { Card, SectionHeader } from '../components/ui/Display'
import { Banner } from '../components/ui/Feedback'
import {
  ApptCard,
  DoctorAvatar,
  DoctorNav,
  DutyPill,
  MODE,
  PatientAvatar,
  PatientMeta,
  PendingActionRow,
  ScheduleRow,
  StatTile,
} from '../components/doctor/index'
import { todaySchedule } from '../mock-data/mock'
import { DEFAULT_APPT_ID } from '../mock-data/seed'
import { useNav } from '../navigation/navigation'
import { RegistrationChecklist } from '../components/doctor/RegistrationChecklist'
import { BankNudge } from '../components/doctor/BankNudge'
import { useAppointments } from '../store/appointments'
import { useAvailability } from '../store/availability'
import { LIVE } from '../services/config'
import { showToast } from '../store/toast'
import { useDoctor } from '../store/doctor'
import { acceptRequest, explainDutyLocked, openPrescriptionForPatient, roomFor, selectAppointment, selectPatient, setOnDuty, startPrescriptionFor } from '../store/flows'
import { useDutyLocked } from '../store/verification'
import { useNotifications } from '../store/notifications'
import { countAwaiting, useRecords } from '../store/records'
import { appointmentsForTab, nextUpcoming, summarize, todaysAppointments } from '../store/selectors'
import { addDays, greeting, longDate, minutesOf, TODAY_KEY, todayHeader } from '../utils/date'
import type { Appointment, PendingAction } from '../types'

const QUICK = [
  { label: 'Start consult', Icon: Play, screen: 'dr-waiting-room', accent: true },
  // Soft hyphen: on a narrow phone it breaks as "Appoint-ments", never mid-syllable.
  { label: 'Appoint\u00ADments', Icon: CalendarDays, screen: 'dr-appointments' },
  { label: 'Patients', Icon: Users, screen: 'dr-patients' },
  { label: 'Availability', Icon: CalendarClock, screen: 'dr-availability' },
]

/** Live: an account KDC+ has paused, as the doctor sees it on Home. */
const ACCOUNT_NOTICE: Record<string, { tone: 'caution' | 'critical'; title: string; body: string }> = {
  on_leave: { tone: 'caution', title: 'Your account is on leave', body: 'Patients can’t book you until KDC+ sets your account active again.' },
  suspended: { tone: 'critical', title: 'Your account is suspended', body: 'You can’t take consultations or be booked. Contact KDC+ support to find out why.' },
  inactive: { tone: 'critical', title: 'Your account is inactive', body: 'You can’t take consultations or be booked. Contact KDC+ support to reactivate it.' },
}

export function DoctorHomeScreen() {
  const nav = useNav()
  const doctor = useDoctor((s) => s.profile)
  const appointments = useAppointments((s) => s.appointments)
  const onDuty = useAppointments((s) => s.onDuty)
  const dutyLocked = useDutyLocked()
  const pendingActions = useAppointments((s) => s.pendingActions)
  const reports = useRecords((s) => s.reports)
  const patients = useRecords((s) => s.patients)
  const patientById = useRecords((s) => s.patientById)
  const hasUnread = useNotifications((s) => s.unreadCount() > 0)
  // Live: the waiting room and the day's list stay current while home is open.
  const { refreshControl } = useLiveRefresh(refreshHome)

  const summary = summarize(appointments)
  const today = todaysAppointments(appointments)
  const waiting = today.filter((a) => a.status === 'waiting')
  // A consultation already started (the call may have dropped, or the app was closed): back into it first.
  const inProgress = today.filter((a) => a.status === 'in-progress')
  const next = nextUpcoming(appointments)
  const nextPatient = next ? patientById(next.patientId) : undefined
  const recent = patients.slice(0, 6)
  // Booked days after today, soonest first: the doctor sees what's coming even on a clear day.
  const comingUp = appointmentsForTab(appointments, 'upcoming').slice(0, 5)
  const comingUpTotal = appointmentsForTab(appointments, 'upcoming').length
  const breakFrom = useAvailability((s) => s.breakFrom)
  const scheduleRows = LIVE
    ? liveScheduleRows(today, breakFrom)
    : todaySchedule.flatMap((row): { row: { time: string; apptId?: string; break?: string }; appt?: Appointment }[] => {
        if (!row.apptId) return [{ row }]
        const appt = appointments.find((a) => a.id === row.apptId)
        return appt && appt.status !== 'cancelled' ? [{ row, appt }] : []
      })
  const breaks = scheduleRows.filter((r) => !r.appt).length
  const accountNotice = LIVE ? ACCOUNT_NOTICE[doctor.accountStatus ?? ''] : undefined
  const awaitingReports = countAwaiting(reports)
  const actions = pendingActions.flatMap((a) =>
    a.id === 'pa2'
      ? awaitingReports
        ? [{ ...a, title: `${awaitingReports} report${awaitingReports > 1 ? 's' : ''} awaiting review` }]
        : []
      : [a],
  )

  const toggleDuty = async () => {
    if (dutyLocked) return explainDutyLocked()
    const goingOff = onDuty
    // The off-duty screen only once the server has taken the change (it says why if not).
    if ((await setOnDuty(!onDuty)) && goingOff) nav.navigate('dr-st-off-duty')
  }
  const join = (a: Appointment) => {
    selectAppointment(a.id)
    // Call already ended: what's left is the wrap-up (notes, prescription, complete).
    nav.navigate(a.awaitingNotes ? 'dr-workspace' : roomFor(a))
  }
  const openAppointment = (id: string) => {
    selectAppointment(id)
    nav.navigate('dr-appointment-detail')
  }
  const startConsult = () => {
    const target = inProgress.find((a) => !a.awaitingNotes) ?? waiting.find((a) => !a.requested) ?? next
    if (target) join(target)
    // Live: nothing to start (never an empty waiting room, or another patient's).
    else if (LIVE) showToast('No consultation to start', 'info', 'Your next appointment will show here when it’s due.')
    else nav.navigate('dr-waiting-room')
  }
  const openAction = (a: PendingAction) => {
    if (a.patientId && a.screen === 'dr-rx-create') {
      if (startPrescriptionFor(a.patientId)) nav.navigate(a.screen)
      return
    }
    if (a.patientId && a.screen === 'dr-followup') openPrescriptionForPatient(a.patientId)
    else if (a.patientId) selectPatient(a.patientId)
    // Live: the report inbox across patients (no one patient chosen).
    else if (LIVE && a.screen === 'dr-reports') selectPatient('')
    nav.navigate(a.screen)
  }

  return (
    <Screen background="bg-canvas" padTop={false} padBottom={false} statusBackdrop="bg-ink-900" refreshControl={refreshControl}>
      <Div className=" h-full overflow-y-auto pb-[112px]">
        {/* ------------------------------------------------- Command header */}
        <Div className="bg-ink-900 px-5 pb-5" style={{ paddingTop: DEVICE.safeTop + 8 }}>
          <Div className="flex-row items-center gap-3">
            <Btn onPress={() => nav.navigate('dr-profile', { tab: 'profile' })} className="tap">
              <DoctorAvatar src={doctor.photo} name={doctor.name} size={42} />
            </Btn>
            <Div className="min-w-0 flex-1">
              <P className="text-caption text-white/50">{greeting()}</P>
              <P className="truncate text-title-sm text-white">{doctor.shortName}</P>
            </Div>
            <DutyPill on={onDuty} locked={dutyLocked} onClick={toggleDuty} />
            <Btn
              onPress={() => nav.navigate('dr-notifications')}
              className="tap relative flex-col h-[38px] w-[38px] items-center justify-center rounded-full bg-white/10 ring-1 ring-inset  ring-white/15"
            >
              <Bell className="h-[17px] w-[17px] text-white" strokeWidth={2.1} />
              {hasUnread && (
                <Span className="absolute right-[9px] top-[9px] h-[7px] w-[7px] rounded-full bg-critical-500 ring-2 ring-ink-900" />
              )}
            </Btn>
          </Div>

          {/* Today at a glance — the three-second read */}
          <Div className="mt-5">
            <Div className="flex-row items-baseline justify-between">
              <P className="text-[11px] font-bold uppercase tracking-[.1em] text-white/45">{todayHeader()}</P>
              <Btn
                onPress={() => nav.navigate('dr-appointments', { tab: 'appointments' })}
                className="tap text-caption font-semibold text-white/70"
              >
                Full day →
              </Btn>
            </Div>
            <Div className="mt-3 flex-row divide-x divide-white/10">
              <StatTile value={summary.total} label="Appointments" onClick={() => nav.navigate('dr-appointments', { tab: 'appointments' })} />
              <StatTile value={summary.waiting} label="Waiting" tone="caution" onClick={() => nav.navigate('dr-appointments', { tab: 'appointments' })} />
              <StatTile value={summary.completed} label="Completed" tone="success" />
              <StatTile value={summary.upcoming} label="Upcoming" tone="brand" />
            </Div>
          </Div>
        </Div>

        {/* Live: the account is on leave, suspended or inactive (set by KDC+), so patients can't book. */}
        {accountNotice && (
          <Div className="mx-5 mt-4">
            <Banner
              tone={accountNotice.tone}
              icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
              title={accountNotice.title}
              body={accountNotice.body}
              action="Contact support"
              onAction={() => nav.navigate('dr-support', { from: 'dr-home' })}
            />
          </Div>
        )}
        {/* Not verified yet: the rest of the registration is finished from here. */}
        <RegistrationChecklist />
        {/* Verified but no (working) bank account: earnings can't be paid out yet. */}
        <BankNudge />

        {/* --------------------------------------------- In progress now --- */}
        {inProgress.map((a) => {
          const p = patientById(a.patientId)
          const { Icon } = MODE[a.mode]
          return (
            <Div key={a.id} className="px-5 pt-4">
              <Div className="overflow-hidden rounded-tile bg-white shadow-card ring-[1.5px] ring-inset ring-vital-300">
                <Div className="flex-row items-center gap-2 bg-vital-50 px-4 py-2">
                  <Span className="relative flex-row h-[7px] w-[7px]">
                    <Span className="absolute inline-flex flex-row h-full w-full animate-ping rounded-full bg-vital-600 opacity-60" />
                    <Span className="relative inline-flex flex-row h-[7px] w-[7px] rounded-full bg-vital-600" />
                  </Span>
                  <P className="text-[11px] font-bold uppercase tracking-[.08em] text-vital-700">{a.awaitingNotes ? 'Call ended · notes pending' : 'Consultation in progress'}</P>
                </Div>
                <Div className="flex-row items-center gap-3 px-4 py-3">
                  <PatientAvatar patient={p} size={40} />
                  <Div className="min-w-0 flex-1">
                    <P className="truncate text-title-sm text-ink-900">{p.name}</P>
                    <P className="truncate text-caption text-ink-500">
                      {a.time} · {MODE[a.mode].full} · {a.id}
                    </P>
                  </Div>
                  <Btn
                    onPress={() => join(a)}
                    accessibilityLabel={a.awaitingNotes ? `Finish the consultation with ${p.name}` : `Rejoin the call with ${p.name}`}
                    className="tap flex-row h-[38px] shrink-0 items-center gap-1.5 rounded-chip bg-vital-600 px-4 text-body-sm font-bold text-white shadow-cta"
                  >
                    {a.awaitingNotes ? null : <Icon className="h-[15px] w-[15px]" strokeWidth={2.4} />}
                    {a.awaitingNotes ? 'Finish consultation' : 'Rejoin call'}
                  </Btn>
                </Div>
              </Div>
            </Div>
          )
        })}

        {/* ------------------------------------------------ Waiting now ---- */}
        {waiting.length > 0 && (
          <Div className="px-5 pt-4">
            <Div className="overflow-hidden rounded-tile bg-white shadow-card ring-[1.5px] ring-inset  ring-caution-200">
              <Div className="flex-row items-center gap-2 bg-caution-50 px-4 py-2">
                <Span className="relative flex-row h-[7px] w-[7px]">
                  <Span className="absolute inline-flex flex-row h-full w-full animate-ping rounded-full bg-caution-600 opacity-60" />
                  <Span className="relative inline-flex flex-row h-[7px] w-[7px] rounded-full bg-caution-600" />
                </Span>
                <P className="text-[11px] font-bold uppercase tracking-[.08em] text-caution-700">
                  {waiting.length} {waiting.length === 1 ? 'patient' : 'patients'} waiting
                </P>
              </Div>
              {waiting.map((a, i) => {
                const p = patientById(a.patientId)
                const { Icon } = MODE[a.mode]
                return (
                  <Div key={a.id} className={`flex-row items-center gap-3 px-4 py-3 ${i < waiting.length - 1 ? 'border-b-[0.5px] border-ink-900/10' : ''}`}>
                    <PatientAvatar patient={p} size={38} />
                    <Div className="min-w-0 flex-1">
                      <P className="truncate text-title-sm text-ink-900">{p.name}</P>
                      <P className="truncate text-caption text-ink-500">
                        {a.time} · {MODE[a.mode].full}
                      </P>
                    </Div>
                    <Btn
                      onPress={() => (!LIVE && a.requested ? acceptRequest(a.id) : join(a))}
                      className="tap flex-row h-[34px] shrink-0 items-center gap-1.5 rounded-chip bg-brand-600 px-4 text-body-sm font-bold text-white shadow-cta"
                    >
                      <Icon className="h-[14px] w-[14px]" strokeWidth={2.4} />
                      {!LIVE && a.requested ? 'Accept' : 'Join'}
                    </Btn>
                  </Div>
                )
              })}
            </Div>
          </Div>
        )}

        {/* ------------------------------------------- Next appointment ---- */}
        {next && nextPatient && (
        <Div className="px-5 pt-5">
          <SectionHeader title="Next appointment" className="!px-0 pb-2.5" />
          <Card elevation="tile" padded={false} className="overflow-hidden">
            <Div className="flex-row items-start gap-3.5 p-4">
              <PatientAvatar patient={nextPatient} size={52} />
              <Div className="min-w-0 flex-1">
                <P className="truncate text-title-sm text-ink-900">{nextPatient.name}</P>
                <PatientMeta patient={nextPatient} extra={next.isFollowUp ? 'Follow-up' : 'New visit'} />
                <P className="mt-1.5 line-clamp-2 text-body-sm leading-[18px] text-ink-500">{next.reason}</P>
              </Div>
              <Div className="shrink-0 text-right">
                <P className="text-title-sm tabular-nums text-ink-900">{next.time}</P>
                <P className="mt-0.5 text-caption text-ink-400">{LIVE ? startsIn(next.time) : next.id === DEFAULT_APPT_ID ? 'in 2h 14m' : 'Today'}</P>
              </Div>
            </Div>

            <Div className="flex-row items-center gap-2 border-t border-ink-100 px-4 py-2.5">
              {React.createElement(MODE[next.mode].Icon, { className: 'h-[14px] w-[14px] shrink-0 text-ink-400', strokeWidth: 2.2 })}
              <Span className="text-caption font-medium text-ink-500">
                {MODE[next.mode].full} · {minutesOf(next.endTime) - minutesOf(next.time)} min
              </Span>
              <Span className="ml-auto text-caption tabular-nums text-ink-400">{next.id}</Span>
            </Div>

            <Btn
              onPress={() => openAppointment(next.id)}
              className="tap flex-row w-full items-center justify-center gap-2 border-t border-ink-100 bg-brand-50/70 py-3 text-body font-bold text-brand-700"
            >
              View Appointment
              <ArrowRight className="h-[15px] w-[15px]" strokeWidth={2.4} />
            </Btn>
          </Card>
        </Div>
        )}

        {/* ----------------------------------------------- Quick actions --- */}
        <Div className="px-5 pt-5">
          <Div className=" grid-cols-4 gap-2.5">
            {QUICK.map((q) => (
              <Btn
                key={q.label}
                onPress={() => (q.accent ? startConsult() : nav.navigate(q.screen))}
                className={`tap  flex-col items-center gap-2 rounded-tile px-1 py-3 ${
                  q.accent ? 'bg-brand-600 shadow-cta' : 'bg-white shadow-tile'
                }`}
              >
                <q.Icon
                  className={`h-[19px] w-[19px] ${q.accent ? 'text-white' : 'text-brand-600'}`}
                  strokeWidth={2.1}
                  fill={q.accent ? 'currentColor' : 'none'}
                />
                {/* Two lines kept for every label, so all four tiles are the same height; a long word hyphenates. */}
                <P
                  numberOfLines={2}
                  textBreakStrategy="highQuality"
                  android_hyphenationFrequency="full"
                  style={{ minHeight: 26 }}
                  className={`self-stretch text-center text-[10.5px] font-bold leading-[13px] ${
                    q.accent ? 'text-white' : 'text-ink-900'
                  }`}
                >
                  {q.label}
                </P>
              </Btn>
            ))}
          </Div>
        </Div>

        {/* --------------------------------------------- Today's schedule -- */}
        {/* Only real appointments: a day with none gets one calm line, never an empty white card. */}
        <Div className="pt-6">
          <SectionHeader
            title="Today's schedule"
            subtitle={scheduleRows.length - breaks > 0 ? `${scheduleRows.length - breaks} ${scheduleRows.length - breaks === 1 ? 'appointment' : 'appointments'}${breaks ? ` · ${breaks} break` : ''}` : undefined}
            action="Calendar"
            onAction={() => nav.navigate('dr-calendar')}
            className="pb-3"
          />
          <Div className="px-5">
            {scheduleRows.length - breaks > 0 ? (
              <Card elevation="tile" className="!px-3 !py-4">
                {scheduleRows.map(({ row, appt }, i) => (
                  <ScheduleRow
                    key={appt ? `appt-${appt.id}` : `break-${row.time}-${i}`}
                    time={row.time}
                    appt={appt}
                    breakLabel={row.break}
                    last={i === scheduleRows.length - 1}
                    onClick={() => appt && openAppointment(appt.id)}
                  />
                ))}
              </Card>
            ) : (
              <Btn
                onPress={() => nav.navigate('dr-availability')}
                className="tap flex-row items-center gap-3.5 rounded-card border border-dashed border-ink-200 px-4 py-3.5"
                accessibilityLabel="No appointments today. Open availability"
              >
                <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[12px] bg-brand-50">
                  <Clock className="h-[18px] w-[18px] text-brand-600" strokeWidth={2.2} />
                </Span>
                <Div className="min-w-0 flex-1 items-start">
                  <P className="text-left text-body font-semibold text-ink-900">A clear day</P>
                  <P className="text-left text-caption text-ink-500">{dutyLocked ? 'Patients can book you once your account is verified.' : onDuty ? 'No appointments booked for today yet.' : 'You’re off duty. Go on duty to take bookings.'}</P>
                </Div>
                <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.4} />
              </Btn>
            )}
          </Div>
        </Div>

        {/* --------------------------------------------------- Coming up --- */}
        {/* The next booked days, one appointment per row (a vertical list on phone and tablet alike). */}
        {comingUp.length > 0 && (
          <Div className="pt-6">
            <SectionHeader
              title="Coming up"
              subtitle={`${comingUpTotal} ${comingUpTotal === 1 ? 'appointment' : 'appointments'} after today`}
              action="All"
              onAction={() => nav.navigate('dr-appointments', { from: 'home-upcoming' })}
              className="pb-3"
            />
            <Div className="gap-3 px-5">
              {comingUp.map((a, i) => (
                <React.Fragment key={a.id}>
                  {/* The day above its first appointment: "Tomorrow · Tue, 8 Dec 2026". */}
                  {i === 0 || comingUp[i - 1].dateKey !== a.dateKey ? (
                    <P className={`text-caption font-bold uppercase tracking-[.06em] text-ink-500 ${i ? 'pt-1' : ''}`}>
                      {a.dateKey === addDays(TODAY_KEY, 1) ? `Tomorrow · ${longDate(a.dateKey)}` : longDate(a.dateKey)}
                    </P>
                  ) : null}
                  <ApptCard appt={a} onClick={() => openAppointment(a.id)} />
                </React.Fragment>
              ))}
            </Div>
          </Div>
        )}

        {/* --------------------------------------------- Pending actions --- */}
        {actions.length > 0 && (
          <Div className="pt-6">
            <SectionHeader title="Pending actions" subtitle={`${actions.length} ${actions.length === 1 ? 'item needs' : 'items need'} you`} className="pb-2.5" />
            <Div className="px-5">
              <Card elevation="tile" padded={false} className="overflow-hidden">
                {actions.map((a, i) => (
                  <PendingActionRow key={a.id} item={a} last={i === actions.length - 1} onClick={() => openAction(a)} />
                ))}
              </Card>
            </Div>
          </Div>
        )}

        {/* ---------------------------------------------- Recent patients -- */}
        {/* The patient at a glance: who, age and sex, blood group, allergies, conditions, last and next visit. */}
        {recent.length > 0 && (
          <Div className="pt-6">
            <SectionHeader
              title="Recent patients"
              subtitle={`${patients.length} under your care`}
              action="All"
              onAction={() => nav.navigate('dr-patients', { tab: 'patients' })}
              className="pb-3"
            />
            {/* A vertical list, one full-width card per row on phone and tablet. */}
            <Div className="gap-3 px-5">
              {recent.map((p) => (
                <Div key={p.id}>
                  <RecentPatientCard
                    patient={p}
                    onOpen={() => {
                      selectPatient(p.id)
                      nav.navigate('dr-patient-profile')
                    }}
                  />
                </Div>
              ))}
            </Div>
            {patients.length > recent.length && (
              <Div className="px-5 pt-3">
                <Btn onPress={() => nav.navigate('dr-patients', { tab: 'patients' })} className="tap flex-row items-center justify-center gap-1.5 rounded-tile bg-white py-3 shadow-tile">
                  <Span className="text-body-sm font-bold text-brand-600">View all {patients.length} patients</Span>
                  <ArrowRight className="h-[14px] w-[14px] text-brand-600" strokeWidth={2.4} />
                </Btn>
              </Div>
            )}
          </Div>
        )}

        <Div className="flex-row items-center justify-center gap-2 px-5 pt-7">
          <Logo variant="wordmark" width={46} className="opacity-40" />
          <Span className="text-caption text-ink-300">for Doctors · v1.0.0</Span>
        </Div>
      </Div>

      <DoctorNav active="home" />
    </Screen>
  )
}

/** Live: today's timeline from the real appointments (not cancelled), with the break if it falls today. */
function liveScheduleRows(today: Appointment[], breakFrom: string): { row: { time: string; apptId?: string; break?: string }; appt?: Appointment }[] {
  const rows: { row: { time: string; apptId?: string; break?: string }; appt?: Appointment }[] = today
    .filter((a) => a.status !== 'cancelled' && a.status !== 'no-show')
    .map((a) => ({ row: { time: a.time.replace(/^0/, ''), apptId: a.id }, appt: a }))
  if (rows.length && breakFrom) rows.push({ row: { time: breakFrom.replace(/^0/, ''), break: 'Break' } })
  return rows.sort((x, y) => minutesOf(x.row.time) - minutesOf(y.row.time))
}

/** "in 2h 14m", "in 25m" or "now", from the device clock. */
function startsIn(time: string): string {
  const now = new Date()
  const diff = minutesOf(time) - (now.getHours() * 60 + now.getMinutes())
  if (diff <= 0) return 'now'
  const h = Math.floor(diff / 60)
  return `in ${h ? `${h}h ` : ''}${diff % 60}m`
}

/** A recent patient, in full: identity, safety flags first (allergies), then history. */
function RecentPatientCard({ patient: p, onOpen }: { patient: import('../types').Patient; onOpen: () => void }) {
  const allergies = p.allergies.filter(Boolean)
  const conditions = p.conditions.filter(Boolean)
  const blood = p.blood && p.blood.trim() !== '—' && p.blood.trim() !== '-' ? p.blood : null
  return (
    <Btn onPress={onOpen} className="tap w-full overflow-hidden rounded-card bg-white shadow-tile" accessibilityLabel={`${p.name}, open record`}>
      <Div className="flex-row items-start gap-3.5 p-4">
        <PatientAvatar patient={p} size={50} />
        <Div className="min-w-0 flex-1 items-start">
          <Div className="w-full flex-row items-center gap-2">
            <P className="min-w-0 flex-1 truncate text-left text-body-lg font-bold text-ink-900">{p.name}</P>
            {p.followUpDue && (
              <Span className="shrink-0 rounded-chip bg-caution-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[.06em] text-caution-700">Follow-up due</Span>
            )}
          </Div>
          <P className="text-left text-body-sm text-ink-500">
            {p.age} yrs · {p.gender}
            {p.city ? ` · ${p.city}` : ''}
          </P>
          <Div className="mt-2 flex-row flex-wrap gap-1.5">
            {blood && (
              <Span className="flex-row items-center gap-1 rounded-chip bg-critical-50 px-2 py-1">
                <Droplet className="h-[11px] w-[11px] text-critical-600" strokeWidth={2.4} />
                <Span className="text-[11px] font-bold text-critical-700">{blood}</Span>
              </Span>
            )}
            {allergies.length ? (
              <Span className="flex-row items-center gap-1 rounded-chip bg-caution-50 px-2 py-1">
                <AlertTriangle className="h-[11px] w-[11px] text-caution-600" strokeWidth={2.4} />
                <Span className="text-[11px] font-bold text-caution-700">Allergic: {allergies.join(', ')}</Span>
              </Span>
            ) : (
              <Span className="rounded-chip bg-vital-50 px-2 py-1 text-[11px] font-semibold text-vital-700">No known allergies</Span>
            )}
            {conditions.map((c) => (
              <Span key={c} className="rounded-chip bg-ink-50 px-2 py-1 text-[11px] font-semibold text-ink-600">{c}</Span>
            ))}
          </Div>
        </Div>
        <ChevronRight className="mt-1 h-[18px] w-[18px] shrink-0 text-ink-300" strokeWidth={2.4} />
      </Div>
      <Div className="flex-row border-t border-ink-100 bg-ink-50/60">
        {[
          { label: 'Last visit', value: p.lastConsult && p.lastConsult !== '—' ? p.lastConsult : 'No visits yet' },
          { label: 'Next', value: p.nextAppointment || 'None booked' },
          { label: 'Visits', value: `${p.consults} with you` },
        ].map((x, k) => (
          <Div key={x.label} className={`min-w-0 flex-1 items-start px-4 py-2.5 ${k ? 'border-l border-ink-100' : ''}`}>
            <P className="text-[10px] font-bold uppercase tracking-[.08em] text-ink-400">{x.label}</P>
            <P className="w-full truncate text-left text-caption font-semibold text-ink-800">{x.value}</P>
          </Div>
        ))}
      </Div>
    </Btn>
  )
}
