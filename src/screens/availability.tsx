import { Btn, Div, P, Span } from '../components/primitives/index'
import React from 'react'
import {
  Plus,
  Trash2,
  Clock,
  CalendarOff,
  Check,
  Info,
  Briefcase,
  Plane,
  Siren,
  UserRound,
  MoreHorizontal,
  Lock,
} from '../components/primitives/icons'
import { Screen } from '../components/ui/Screen'
import { ScreenHeader } from '../components/ui/Nav'
import { Button, IconButton, StickyBar } from '../components/ui/Button'
import { Field, SelectField, TextArea, Toggle } from '../components/ui/Inputs'
import { Card, Divider, SectionHeader, StatusBadge } from '../components/ui/Display'
import { Banner, ModalSheet } from '../components/ui/Feedback'
import { FieldError, useZodForm } from '../components/ui/Form'
import { MODE } from '../components/doctor/index'
import { blockReasons } from '../mock-data/mock'
import { useNav } from '../navigation/navigation'
import { useController } from 'react-hook-form'
import { useAppointments } from '../store/appointments'
import { useAvailability } from '../store/availability'
import { useDoctor } from '../store/doctor'
import { blockTime, explainDutyLocked, setOnDuty } from '../store/flows'
import { useDutyLocked } from '../store/verification'
import { useRecords } from '../store/records'
import { useSelection } from '../store/selection'
import { affectedByBlock, bookedThisWeek, liveSlotSummary, slotSummary, todaysAppointments } from '../store/selectors'
import { showToast } from '../store/toast'
import type { Mode, WorkingDay } from '../types'
import { OFFERED_MODES } from '../types'
import { LIVE } from '../services/config'
import { ServiceError } from '../services'
import { addDays, dateOptions, daysBetween, keyOfLabel, longDate, shortDate, TIME_OPTIONS, TODAY_KEY, todayHeader } from '../utils/date'
import { blockTimeSchema, scheduleSchema, type BlockTimeForm, type ScheduleForm } from '../validation/schemas'

/* ============================================== 12 — My availability ====== */

export function AvailabilityScreen() {
  const nav = useNav()
  const week = useAvailability((st) => st.week)
  const duration = useAvailability((st) => st.duration)
  const blocked = useAvailability((st) => st.blocked)
  const toggleDay = useAvailability((st) => st.toggleDay)
  const removeBlock = useAvailability((st) => st.removeBlock)
  const [removing, setRemoving] = React.useState<(typeof blocked)[number] | null>(null)
  const onDuty = useAppointments((st) => st.onDuty)
  const dutyLocked = useDutyLocked()
  const appointments = useAppointments((st) => st.appointments)
  // Live: today's own weekday (the week runs Mon–Sun); the demo is set on a Monday.
  const today = LIVE ? week[(new Date().getDay() + 6) % 7] : week[0]
  const active = todaysAppointments(appointments).filter((x) => x.status !== 'cancelled' && x.status !== 'no-show').length
  const todaySlots = LIVE ? liveSlotSummary(today, duration, active, blocked, TODAY_KEY) : slotSummary(today, duration, active)
  // A long day draws at most 40 boxes, each standing for a share of the slots.
  const boxes = Math.min(todaySlots.total, 40)
  const scale = boxes ? todaySlots.total / boxes : 1

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="My availability" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        {/* Duty state */}
        <Card elevation="tile">
          <Div className="flex-row items-center gap-3.5">
            <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[12px] bg-vital-50">
              <Check className="h-[19px] w-[19px] text-vital-600" strokeWidth={2.6} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-title-sm text-ink-900">Accepting appointments</P>
              <P className="mt-0.5 text-body-sm text-ink-500">{dutyLocked ? 'Opens once your account is verified' : 'Patients can book your open slots'}</P>
            </Div>
            {dutyLocked ? (
              <Btn onPress={explainDutyLocked} accessibilityLabel="Not verified yet" className="tap flex-row items-center gap-1.5 rounded-chip bg-caution-50 px-2.5 py-1.5">
                <Lock className="h-[12px] w-[12px] text-caution-600" strokeWidth={2.6} />
                <Span className="text-[11.5px] font-bold text-caution-700">Not verified</Span>
              </Btn>
            ) : (
              <Toggle on={onDuty} onClick={() => void setOnDuty(!onDuty)} />
            )}
          </Div>
        </Card>

        {/* Today */}
        <Card elevation="tile">
          <Div className="flex-row items-baseline justify-between">
            <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">{todayHeader()}</P>
            <Span className="text-caption font-semibold text-vital-700">{todaySlots.open} slots open</Span>
          </Div>

          {/* Slot ribbon — load at a glance, with counts not just colour */}
          <Div className="mt-3 flex-row gap-[3px]">
            {Array.from({ length: boxes }).map((_, i) => (
              <Span
                key={i}
                className={`h-[26px] flex-1 rounded-[3px] ${
                  i * scale < todaySlots.booked ? 'bg-brand-600' : i * scale < todaySlots.booked + todaySlots.open ? 'bg-brand-100' : 'bg-ink-100'
                }`}
              />
            ))}
          </Div>
          <Div className="mt-2.5 flex-row items-center gap-4">
            <Legend color="bg-brand-600" label={`${todaySlots.booked} booked`} />
            <Legend color="bg-brand-100" label={`${todaySlots.open} open`} />
            <Legend color="bg-ink-100" label={`${todaySlots.blocked} blocked`} />
          </Div>

          <Divider className="my-3.5" />
          <Div className="gap-1.5">
            {today.sessions.map((session) => `${session.from} – ${session.to}`).map((b) => (
              <Div key={b} className="flex-row items-center gap-2.5">
                <Clock className="h-[14px] w-[14px] shrink-0 text-ink-400" strokeWidth={2.2} />
                <Span className="text-body font-semibold tabular-nums text-ink-800">{b}</Span>
              </Div>
            ))}
          </Div>
        </Card>

        {/* Weekly schedule */}
        <Div>
          <SectionHeader title="Weekly schedule" action="Edit" onAction={() => nav.navigate('dr-edit-availability')} className="!px-0 pb-2.5" />
          <Card elevation="tile" padded={false} className="overflow-hidden">
            {week.map((d, i, arr) => (
              <Div key={d.day} className={`flex-row items-start gap-3.5 px-4 py-3 ${i < arr.length - 1 ? 'border-b-[0.5px] border-ink-900/10' : ''}`}>
                <Div className="w-[38px] shrink-0 pt-[1px]">
                  <P className={`text-body-sm font-bold ${d.on ? 'text-ink-900' : 'text-ink-300'}`}>{d.short}</P>
                </Div>
                <Div className="min-w-0 flex-1">
                  {d.on ? (
                    <>
                      <Div className="gap-0.5">
                        {d.sessions.map((b) => (
                          <P key={b.from} className="text-body font-medium tabular-nums text-ink-800">
                            {b.from} – {b.to}
                          </P>
                        ))}
                      </Div>
                      <Div className="mt-1.5 flex-row gap-1.5">
                        {d.modes.map((m) => {
                          const { Icon } = MODE[m]
                          return (
                            <Span key={m} className="flex-col h-[20px] w-[20px] items-center justify-center rounded-[6px] bg-ink-50">
                              <Icon className="h-[11px] w-[11px] text-ink-500" strokeWidth={2.4} />
                            </Span>
                          )
                        })}
                      </Div>
                    </>
                  ) : (
                    <P className="text-body text-ink-300">Not available</P>
                  )}
                </Div>
                <Toggle on={d.on} onClick={() => toggleDay(d.short)} />
              </Div>
            ))}
          </Card>
        </Div>

        {/* Blocked */}
        <Div>
          <SectionHeader title="Blocked time" action="Add" onAction={() => nav.navigate('dr-block-time')} className="!px-0 pb-2.5" />
          <Div className="gap-2">
            {blocked.map((b) => (
              <Div key={b.id} className="flex-row items-center gap-3.5 rounded-tile bg-white p-3.5 shadow-tile">
                <Span className="flex-col h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[11px] bg-ink-50">
                  <CalendarOff className="h-[16px] w-[16px] text-ink-500" strokeWidth={2.1} />
                </Span>
                <Div className="min-w-0 flex-1">
                  <P className="truncate text-body-lg font-semibold text-ink-900">{b.label}</P>
                  <P className="truncate text-caption text-ink-400">
                    {b.date} · {b.time}
                  </P>
                </Div>
                <StatusBadge tone="neutral">{b.reason}</StatusBadge>
                <IconButton size={30} label="Remove" onClick={() => setRemoving(b)}>
                  <Trash2 className="h-[14px] w-[14px] text-ink-400" strokeWidth={2.2} />
                </IconButton>
              </Div>
            ))}
          </Div>
        </Div>
      </Div>

      <ModalSheet
        visible={removing !== null}
        title="Remove this block?"
        subtitle={removing ? `${removing.date} · ${removing.time}` : undefined}
        onClose={() => setRemoving(null)}
        footer={
          <Div className="flex-row gap-2.5">
            <Button variant="tertiary" className="flex-1" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              onClick={() => {
                if (removing) void removeBlock(removing.id)
                setRemoving(null)
              }}
            >
              Remove
            </Button>
          </Div>
        }
      >
        <P className="pb-2 text-body leading-[22px] text-ink-600">Patients can book these times again. Appointments cancelled by the block stay cancelled.</P>
      </ModalSheet>

      <StickyBar>
        <Div className="flex-row gap-2.5">
          <Button variant="tertiary" className="flex-1" onClick={() => nav.navigate('dr-block-time')}>
            Block time
          </Button>
          <Button className="flex-1" onClick={() => nav.navigate('dr-edit-availability')}>
            Edit Schedule
          </Button>
        </Div>
      </StickyBar>
    </Screen>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Span className="flex-row items-center gap-1.5 text-caption text-ink-500">
      <Span className={`h-[8px] w-[8px] rounded-[2px] ${color}`} />
      {label}
    </Span>
  )
}

/* =========================================== 13 — Edit availability ====== */

export function EditAvailabilityScreen() {
  const nav = useNav()
  const storeWeek = useAvailability((st) => st.week)
  const storeDuration = useAvailability((st) => st.duration)
  const storeBreakFrom = useAvailability((st) => st.breakFrom)
  const storeBreakTo = useAvailability((st) => st.breakTo)
  const storeModes = useAvailability((st) => st.modesOffered)
  const saveSchedule = useAvailability((st) => st.saveSchedule)
  const fees = useDoctor((st) => st.profile.fees)
  const modesEnabled = useDoctor((st) => st.profile.modesEnabled)
  /* Live: the server books a type only when it is switched on with a fee (Consultation fees). */
  const bookable = (m: Mode) => !LIVE || (modesEnabled[m] && fees[m] > 0)
  /* No type is bookable yet (a new doctor): the hours can be saved once a fee is set in Consultation fees. */
  const needsFee = LIVE && !OFFERED_MODES.some((m) => bookable(m))
  /* Save with no fee yet: Consultation fees opens on top (this screen keeps the edits) and the hours save on return. */
  const awaitingFee = React.useRef(false)
  const openFees = () => nav.navigate('dr-fees', { from: 'dr-edit-availability' })
  const appointments = useAppointments((st) => st.appointments)
  const [editing, setEditing] = React.useState(0)
  const [copyTo, setCopyTo] = React.useState<number[]>([])

  const form = useZodForm<ScheduleForm>(scheduleSchema, {
    // Audio is no longer offered: an older schedule's audio type is dropped.
    days: storeWeek.map((d) => ({ ...d, modes: d.modes.filter((m) => m !== 'audio') })),
    breakFrom: storeBreakFrom,
    breakTo: storeBreakTo,
    duration: storeDuration,
    // No longer edited here (Consultation fees decides the types), so never start with an empty, unfixable value.
    modesOffered: storeModes.some((m) => m !== 'audio') ? storeModes.filter((m) => m !== 'audio') : [...OFFERED_MODES],
  })
  const { field: days, fieldState: daysState } = useController({ control: form.control, name: 'days' })
  const { field: breakFrom } = useController({ control: form.control, name: 'breakFrom' })
  const { field: breakTo, fieldState: breakState } = useController({ control: form.control, name: 'breakTo' })
  const { field: duration } = useController({ control: form.control, name: 'duration' })

  const week: WorkingDay[] = days.value
  const current = week[editing]
  const updateDay = (patch: Partial<WorkingDay>) =>
    days.onChange(week.map((d, i) => (i === editing ? { ...d, ...patch } : d)))
  const setSession = (i: number, patch: Partial<{ from: string; to: string }>) =>
    updateDay({ sessions: current.sessions.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  const addSession = () => {
    const last = current.sessions[current.sessions.length - 1]
    updateDay({ on: true, sessions: [...current.sessions, last ? { from: last.to, to: last.to } : { from: '09:00 AM', to: '01:00 PM' }] })
  }
  const removeSession = (i: number) => updateDay({ sessions: current.sessions.filter((_, j) => j !== i) })
  /* Tapping a day only selects it for editing; whether it is a working day is its own switch. */
  const pressDay = (i: number) => {
    setEditing(i)
    setCopyTo([])
  }
  /* Several days at once: copy the day being edited (its sessions) to the days picked here, switching them on. */
  const toggleCopy = (i: number) => setCopyTo((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]))
  const pickPreset = (indexes: number[]) => setCopyTo(indexes.filter((i) => i !== editing))
  const applyCopy = () => {
    if (!copyTo.length) return
    days.onChange(
      week.map((d, i) =>
        copyTo.includes(i) ? { ...d, on: true, sessions: current.sessions.map((x) => ({ ...x })), modes: current.modes.length ? current.modes : d.modes } : d,
      ),
    )
    showToast(`${current.day}’s hours copied to ${copyTo.length} ${copyTo.length === 1 ? 'day' : 'days'}`, 'success', 'Save the schedule to keep them.')
    setCopyTo([])
  }
  const setWorking = (on: boolean) => {
    if (!on) return updateDay({ on: false })
    // Switched on with no hours yet: start from another working day's hours (or a usual morning).
    const template = week.find((d, i) => i !== editing && d.on && d.sessions.length)
    updateDay({
      on: true,
      sessions: current.sessions.length ? current.sessions : template ? template.sessions : [{ from: '09:00 AM', to: '01:00 PM' }],
      modes: current.modes.length ? current.modes : (template?.modes ?? current.modes),
    })
  }

  const dayErrors = (daysState.error as any)?.[editing]
  const sessionError = (i: number) => dayErrors?.sessions?.[i]?.message as string | undefined
  const dayError = dayErrors?.sessions?.message as string | undefined

  /* Points at a problem wherever it is: the day it belongs to is selected, and it is said out loud. */
  const showProblem = (dayIndex: number | null, message: string) => {
    if (dayIndex !== null && dayIndex >= 0) setEditing(dayIndex)
    showToast('Couldn’t save the schedule', 'critical', message)
  }
  const onInvalid = (errors: any) => {
    // The auto-save after the fee didn't run: a later manual save is an ordinary one.
    afterFeeRef.current = false
    const dayIdx = Array.isArray(errors.days) ? errors.days.findIndex((d: any) => d) : -1
    if (dayIdx >= 0) {
      const d = errors.days[dayIdx]
      const msg = d?.sessions?.message ?? (Array.isArray(d?.sessions) ? d.sessions.find((x: any) => x)?.message : undefined) ?? 'Check this day’s sessions'
      return showProblem(dayIdx, `${week[dayIdx].day}: ${msg}`)
    }
    if (errors.breakTo) return showProblem(null, errors.breakTo.message)
    if (errors.modesOffered) return showProblem(null, errors.modesOffered.message)
    showProblem(null, 'Check the highlighted fields.')
  }
  const [saving, setSaving] = React.useState(false)
  const afterFeeRef = React.useRef(false)
  const submit = form.handleSubmit(async (v) => {
    const afterFee = afterFeeRef.current
    afterFeeRef.current = false
    // Every working day takes the consultation types the doctor offers on Consultation fees (switched on, with a fee);
    // they are chosen there only, not on this screen.
    const offered = (LIVE ? (OFFERED_MODES as Mode[]) : v.modesOffered).filter((m) => m !== 'audio' && bookable(m))
    if (!offered.length) {
      awaitingFee.current = true
      showToast('Set your consultation fee', 'caution', 'Your hours are saved as soon as your fee is.')
      openFees()
      return
    }
    const days = v.days.map((d) => (d.on ? { ...d, modes: offered } : d))
    setSaving(true)
    try {
      await saveSchedule(days, v.duration, v.breakFrom, v.breakTo, offered)
    } catch (e) {
      // The server names the field, e.g. "days.2.sessions.0": select that day and say what is wrong.
      const field = e instanceof ServiceError ? (e.field ?? '') : ''
      const m = /^days\.(\d+)/.exec(field)
      const sent = days.filter((d) => d.on && d.sessions.length)
      const dayIndex = m ? week.findIndex((d) => d.short === sent[Number(m[1])]?.short) : null
      showProblem(dayIndex, e instanceof Error ? e.message : 'Please try again.')
      return
    } finally {
      setSaving(false)
    }
    showToast('Schedule saved')
    // Saved right after the fee (Consultation fees was just done): back to where the schedule was opened from.
    if (afterFee) {
      if (nav.from === 'dr-clinic' || nav.from === 'dr-home') nav.back()
      else nav.navigate('dr-availability')
      return
    }
    // Next step: Consultation fees, in place of this screen (saving fees then goes back to where the schedule was opened from).
    nav.navigate('dr-fees', { replace: true, from: nav.from })
  }, onInvalid)

  // Back from Consultation fees with a fee now set: finish the save the doctor started.
  React.useEffect(() => {
    if (!needsFee && awaitingFee.current) {
      awaitingFee.current = false
      afterFeeRef.current = true
      void submit()
    }
  }, [needsFee]) // eslint-disable-line react-hooks/exhaustive-deps

  const booked = bookedThisWeek(appointments)

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Edit schedule" subtitle="Applies from tomorrow" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        <Card elevation="tile">
          <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Working days</P>
          <Div className="flex-row gap-1.5">
            {week.map((d, i) => {
              const selected = i === editing
              const hasError = Boolean((daysState.error as any)?.[i])
              return (
                <Btn
                  key={d.short}
                  onPress={() => pressDay(i)}
                  accessibilityLabel={`${d.day}${d.on ? ', working day' : ', day off'}${selected ? ', selected' : ''}`}
                  className={`tap h-[50px] flex-1 flex-col items-center justify-center gap-1 rounded-[11px] ${
                    selected
                      ? d.on
                        ? 'bg-brand-600 shadow-cta ring-2 ring-offset-2 ring-brand-600'
                        : 'bg-brand-50 ring-2 ring-inset ring-brand-600'
                      : d.on
                        ? 'bg-brand-100'
                        : 'bg-white ring-1 ring-inset ring-ink-200'
                  }`}
                >
                  <Span className={`text-body-sm font-bold ${selected && d.on ? 'text-white' : d.on || selected ? 'text-brand-700' : 'text-ink-400'}`}>{d.short}</Span>
                  {/* A dot marks a working day, so the whole week reads at a glance. */}
                  <Span className={`h-[5px] w-[5px] rounded-full ${hasError ? 'bg-critical-500' : d.on ? (selected ? 'bg-white' : 'bg-brand-600') : 'bg-transparent'}`} />
                </Btn>
              )
            })}
          </Div>
          <P className="mt-2 text-caption text-ink-400">Tap a day to set its hours, then copy them to other days below. A dot marks a working day.</P>
        </Card>

        <Card elevation="tile">
          <Div className="mb-3 flex-row items-center justify-between">
            <Div className="min-w-0 flex-1">
              <P className="text-title-sm text-ink-900">{current.day}</P>
              <P className="text-caption text-ink-500">{current.on ? 'Working day' : 'Day off: patients can’t book'}</P>
            </Div>
            {/* key: the switch starts from this day's state when another day is picked. */}
            <Toggle key={current.short} on={current.on} onClick={() => setWorking(!current.on)} />
          </Div>
          {current.on && (
            <Div className="mb-3 flex-row items-center justify-between">
              <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Sessions</P>
              <Btn onPress={addSession} className="tap flex-row items-center gap-1 text-body-sm font-semibold text-brand-600">
                <Plus className="h-[14px] w-[14px]" strokeWidth={2.6} />
                Add session
              </Btn>
            </Div>
          )}

          {current.on && current.sessions.map((session, i) => (
            <Div key={i} className={i > 0 ? 'mt-2.5' : ''}>
              <Div className="flex-row items-center gap-2.5">
                <Div className="min-w-0 flex-1">
                  <P className="mb-1 text-caption text-ink-400">Start</P>
                  <SelectField value={session.from} options={TIME_OPTIONS} title="Session start" onChange={(from) => setSession(i, { from })} />
                </Div>
                <Span className="mt-5 text-ink-300">—</Span>
                <Div className="min-w-0 flex-1">
                  <P className="mb-1 text-caption text-ink-400">End</P>
                  <SelectField value={session.to} options={TIME_OPTIONS} title="Session end" onChange={(to) => setSession(i, { to })} />
                </Div>
                <IconButton size={34} label="Remove session" className="mt-5" onClick={() => removeSession(i)}>
                  <Trash2 className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
                </IconButton>
              </Div>
              <FieldError message={sessionError(i)} />
            </Div>
          ))}
          {current.on && current.sessions.length === 0 && <P className="text-body text-ink-400">No sessions yet. Add one to open this day for bookings.</P>}
          <FieldError message={dayError} />

          <Divider className="my-3.5" />

          <P className="mb-2 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Break</P>
          <Div className="flex-row items-center gap-2.5">
            <Div className="min-w-0 flex-1">
              <SelectField value={breakFrom.value} options={TIME_OPTIONS} title="Break start" onChange={breakFrom.onChange} />
            </Div>
            <Span className="text-ink-300">—</Span>
            <Div className="min-w-0 flex-1">
              <SelectField value={breakTo.value} options={TIME_OPTIONS} title="Break end" onChange={breakTo.onChange} />
            </Div>
          </Div>
          <FieldError message={breakState.error?.message} />
        </Card>

        {current.on && current.sessions.length > 0 && (
          <Card elevation="tile">
            <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Use these hours on other days</P>
            <P className="mt-1 text-caption text-ink-400">
              Select one or more days: they get {current.day}’s sessions and become working days.
            </P>
            <Div className="mt-3 flex-row gap-1.5">
              {week.map((d, i) => {
                const self = i === editing
                const picked = copyTo.includes(i)
                return (
                  <Btn
                    key={d.short}
                    disabled={self}
                    onPress={() => toggleCopy(i)}
                    accessibilityLabel={`${d.day}${picked ? ', selected' : ''}`}
                    className={`tap h-[40px] flex-1 items-center justify-center rounded-[10px] ${
                      self ? 'bg-ink-50 opacity-50' : picked ? 'bg-brand-600 shadow-cta' : 'bg-white ring-1 ring-inset ring-ink-200'
                    }`}
                  >
                    <Span className={`text-body-sm font-bold ${picked ? 'text-white' : 'text-ink-600'}`}>{d.short}</Span>
                  </Btn>
                )
              })}
            </Div>
            <Div className="mt-2.5 flex-row flex-wrap gap-2">
              {[
                { label: 'Mon–Fri', days: [0, 1, 2, 3, 4] },
                { label: 'Mon–Sat', days: [0, 1, 2, 3, 4, 5] },
                { label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
              ].map((p) => (
                <Btn key={p.label} onPress={() => pickPreset(p.days)} className="tap rounded-full bg-brand-50 px-3 py-1.5">
                  <Span className="text-caption font-semibold text-brand-700">{p.label}</Span>
                </Btn>
              ))}
              {copyTo.length > 0 && (
                <Btn onPress={() => setCopyTo([])} className="tap rounded-full px-3 py-1.5">
                  <Span className="text-caption font-semibold text-ink-500">Clear</Span>
                </Btn>
              )}
            </Div>
            <Button className="mt-3" variant="secondary" disabled={!copyTo.length} onClick={applyCopy}>
              {copyTo.length ? `Copy to ${copyTo.length} ${copyTo.length === 1 ? 'day' : 'days'}` : 'Select days to copy to'}
            </Button>
          </Card>
        )}

        <Card elevation="tile">
          <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Consultation duration</P>
          <Div className="flex-row gap-2">
            {[10, 15, 20, 30].map((d) => (
              <Btn
                key={d}
                onPress={() => duration.onChange(d)}
                className={`tap h-[42px] flex-1 rounded-[11px] text-body-sm font-bold  ${
                  duration.value === d ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-700 ring-1 ring-inset  ring-ink-200'
                }`}
              >
                {d} min
              </Btn>
            ))}
          </Div>
          <P className="mt-2.5 text-caption text-ink-400">Determines how many slots each session generates.</P>
        </Card>

        <Banner
          tone="caution"
          icon={<Info className="h-[16px] w-[16px]" strokeWidth={2.2} />}
          title={`${booked} appointments already booked this week`}
          body="Reducing hours will not cancel them. You will be asked to reschedule any affected slots."
        />
      </Div>

      <StickyBar>
        <Button onClick={submit} loading={saving || form.formState.isSubmitting} disabled={saving}>Save schedule</Button>
      </StickyBar>
    </Screen>
  )
}

/* ================================================== 14 — Block time ====== */

const REASON_ICON: Record<string, React.ComponentType<any>> = {
  Personal: UserRound,
  Meeting: Briefcase,
  Leave: Plane,
  Emergency: Siren,
  Other: MoreHorizontal,
}

export function BlockTimeScreen() {
  const nav = useNav()
  const preset = useSelection((st) => st.blockFromKey)
  const appointments = useAppointments((st) => st.appointments)
  const patientById = useRecords((st) => st.patientById)
  const dates = React.useMemo(() => dateOptions(120), [])
  const [confirming, setConfirming] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => () => useSelection.getState().select({ blockFromKey: null }), [])

  const form = useZodForm<BlockTimeForm>(blockTimeSchema, {
    reason: 'Leave',
    // Live: tomorrow, one day; the demo keeps the blueprint's 12–14 Oct.
    fromKey: preset ?? (LIVE ? addDays(TODAY_KEY, 1) : '2026-10-12'),
    toKey: preset ?? (LIVE ? addDays(TODAY_KEY, 1) : addDays('2026-10-12', 2)),
    allDay: true,
    from: '09:00 AM',
    to: '01:00 PM',
    note: '',
  })
  const { field: reason } = useController({ control: form.control, name: 'reason' })
  const { field: fromKey } = useController({ control: form.control, name: 'fromKey' })
  const { field: toKey, fieldState: toState } = useController({ control: form.control, name: 'toKey' })
  const { field: allDay } = useController({ control: form.control, name: 'allDay' })
  const { field: from } = useController({ control: form.control, name: 'from' })
  const { field: to, fieldState: timeState } = useController({ control: form.control, name: 'to' })
  const { field: note, fieldState: noteState } = useController({ control: form.control, name: 'note' })

  const affected = affectedByBlock(appointments, { fromKey: fromKey.value, toKey: toKey.value, allDay: allDay.value, from: from.value, to: to.value })
  const dayCount = daysBetween(fromKey.value, toKey.value) + 1
  const range = fromKey.value === toKey.value ? shortDate(fromKey.value) : `${shortDate(fromKey.value).split(' ')[0]} – ${shortDate(toKey.value)}`

  // Confirm only when booked patients would be cancelled; with none affected the sheet had nothing to say.
  const openConfirm = () => (affected.length ? form.handleSubmit(() => setConfirming(true))() : confirm())
  const confirm = form.handleSubmit(async (v) => {
    setBusy(true)
    try {
      await blockTime(v)
    } catch (e) {
      // The server's reason (overlaps another block, in the past…); the form stays to fix it.
      showToast('Couldn’t block this time', 'critical', e instanceof Error ? e.message : undefined)
      return
    } finally {
      setBusy(false)
      setConfirming(false)
    }
    showToast('Time blocked')
    nav.navigate('dr-availability')
  })

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Block time" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        <Card elevation="tile">
          <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Reason</P>
          <Div className=" grid-cols-3 gap-2">
            {blockReasons.map((r) => {
              const Icon = REASON_ICON[r]
              const on = reason.value === r
              return (
                <Btn
                  key={r}
                  onPress={() => reason.onChange(r)}
                  className={`tap  flex-col items-center gap-1.5 rounded-[11px] py-3  ${
                    on ? 'bg-brand-600 shadow-cta' : 'bg-white ring-1 ring-inset  ring-ink-200'
                  }`}
                >
                  <Icon className={`h-[16px] w-[16px] ${on ? 'text-white' : 'text-ink-500'}`} strokeWidth={2.2} />
                  <Span className={`text-[11px] font-bold ${on ? 'text-white' : 'text-ink-700'}`}>{r}</Span>
                </Btn>
              )
            })}
          </Div>
        </Card>

        <Card elevation="tile">
          <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">When</P>
          <Div className="gap-3">
            <Field label="From">
              <SelectField
                value={longDate(fromKey.value)}
                options={dates.map((d) => d.label)}
                title="From"
                onChange={(label) => {
                  const key = keyOfLabel(label, dates)
                  if (key) fromKey.onChange(key)
                }}
              />
            </Field>
            <Field label="To" error={toState.error?.message}>
              <SelectField
                value={longDate(toKey.value)}
                options={dates.map((d) => d.label)}
                title="To"
                onChange={(label) => {
                  const key = keyOfLabel(label, dates)
                  if (key) toKey.onChange(key)
                }}
              />
            </Field>

            <Div className="flex-row items-center justify-between rounded-[11px] bg-ink-50 px-3.5 py-3">
              <Span className="text-body-lg font-semibold text-ink-900">All day</Span>
              <Toggle on={allDay.value} onClick={() => allDay.onChange(!allDay.value)} />
            </Div>

            {!allDay.value && (
              <Div>
                <Div className="flex-row items-center gap-2.5">
                  <Div className="min-w-0 flex-1">
                    <SelectField value={from.value} options={TIME_OPTIONS} title="From time" onChange={from.onChange} />
                  </Div>
                  <Span className="text-ink-300">—</Span>
                  <Div className="min-w-0 flex-1">
                    <SelectField value={to.value} options={TIME_OPTIONS} title="To time" onChange={to.onChange} />
                  </Div>
                </Div>
                <FieldError message={timeState.error?.message} />
              </Div>
            )}
          </Div>
        </Card>

        <Card elevation="tile">
          <Field label="Note (optional)" hint="Only you can see this." error={noteState.error?.message}>
            <TextArea value={note.value} onChangeText={note.onChange} placeholder="e.g. Conference — Cardiological Society of India" className="min-h-[88px]" />
          </Field>
        </Card>

        {affected.length > 0 && (
          <Banner
            tone="critical"
            icon={<Info className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title={`${affected.length} appointment${affected.length === 1 ? '' : 's'} fall in this period`}
            body={LIVE ? "Blocking cancels these appointments. The patients are notified and refunded in full." : "Blocking will notify these patients and offer them your next available slots."}
          />
        )}
      </Div>

      <StickyBar>
        <Div className="mb-3 flex-row items-center justify-between">
          <Span className="text-body-sm text-ink-500">{range} · {allDay.value ? 'All day' : `${from.value} – ${to.value}`}</Span>
          <Span className="text-body-sm font-bold text-ink-900">{dayCount} {dayCount === 1 ? 'day' : 'days'}</Span>
        </Div>
        <Button variant="danger" loading={busy && !confirming} onClick={openConfirm}>
          Block Time
        </Button>
      </StickyBar>

      <ModalSheet
        visible={confirming}
        title="Confirm block"
        subtitle={`${range} · ${allDay.value ? 'All day' : `${from.value} – ${to.value}`}`}
        onClose={() => setConfirming(false)}
        footer={
          <Div className="flex-row gap-2.5">
            <Button variant="tertiary" className="flex-1" onClick={() => setConfirming(false)}>
              Keep schedule
            </Button>
            <Button variant="danger" className="flex-1" loading={busy} onClick={confirm}>
              Block Time
            </Button>
          </Div>
        }
      >
        <Div className="gap-2 pb-2">
          {affected.length === 0 && <P className="text-body text-ink-500">No booked patients are affected.</P>}
          {affected.length > 0 && (
            <P className="text-body-sm font-semibold text-critical-700">
              {LIVE ? "These appointments will be cancelled, and the patients notified and refunded:" : "These patients will be cancelled and offered your next available slots:"}
            </P>
          )}
          {affected.map((a) => (
            <Div key={a.id} className="flex-row items-center justify-between rounded-[11px] bg-ink-50 px-3.5 py-2.5">
              <P className="min-w-0 flex-1 truncate text-body font-semibold text-ink-900">{patientById(a.patientId).name}</P>
              <Span className="shrink-0 text-caption tabular-nums text-ink-500">{a.date.split(', ')[1]} · {a.time}</Span>
            </Div>
          ))}
        </Div>
      </ModalSheet>
    </Screen>
  )
}
