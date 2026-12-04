import React from 'react'
import { Btn, Div, P, Span } from '../primitives/index'
import { Check, ChevronRight, Clock, FileText, IndianRupee, Landmark, MapPin, Award, UserRound, ShieldCheck } from '../primitives/icons'
import { Button } from '../ui/Button'
import { ModalSheet } from '../ui/Feedback'
import { useNav } from '../../navigation/navigation'
import { useVerification } from '../../store/verification'
import { useDoctor } from '../../store/doctor'
import { useBank } from '../../store/bank'
import { useAvailability } from '../../store/availability'
import { showToast } from '../../store/toast'
import { ServiceError } from '../../services'
import { LIVE } from '../../services/config'

/**
 * Registration is finished from Home: after the doctor's details, the app opens Home and asks for
 * the rest here (documents, qualifications, clinic address, consultation fees, the bank account
 * earnings are paid into), then the
 * application is submitted for review from the same card. The server's list of what is still
 * missing decides each item, so the app and the review team agree.
 */

/** Which registration step VerificationScreen should open on (set just before navigating there). */
let pendingStep: 1 | 2 | null = null
export function takePendingRegistrationStep(): 1 | 2 | null {
  const s = pendingStep
  pendingStep = null
  return s
}

/**
 * Which checklist row each of the server's "still missing" items belongs to
 * (VerificationService.missingForSubmit). Documents first: "Upload your qualification
 * certificate" is a document, not the Qualifications row.
 */
export function missingItemRow(item: string): 'details' | 'documents' | 'qualifications' | 'fees' | null {
  if (/^upload/i.test(item)) return 'documents'
  if (/registration details/i.test(item)) return 'details'
  if (/qualification|^correct or remove/i.test(item)) return 'qualifications'
  if (/consultation type|fee/i.test(item)) return 'fees'
  return null
}

interface Item {
  key: string
  title: string
  detail: string
  done: boolean
  Icon: typeof FileText
  open: () => void
}

function useChecklist(): { items: Item[]; allDone: boolean } {
  const nav = useNav()
  const missing = useVerification((s) => s.missingItems)
  const documents = useVerification((s) => s.documents)
  const address = useDoctor((s) => s.profile.address)
  const hasBank = useBank((s) => s.hasAccount)
  const bankFailure = useBank((s) => s.failure)
  const bank = useBank((s) => s.bank)
  const week = useAvailability((s) => s.week)
  const workingDays = week.filter((d) => d.on && d.sessions.length).length
  const has = (row: NonNullable<ReturnType<typeof missingItemRow>>) => missing.some((m) => missingItemRow(m) === row)
  const needed = documents.filter((d) => d.state === 'missing' || d.state === 'rejected').length
  const uploaded = documents.length - needed
  const items: Item[] = [
    {
      key: 'details',
      title: 'Registration details',
      detail: 'Name, council registration and specializations',
      done: !has('details'),
      Icon: UserRound,
      open: () => {
        pendingStep = 1
        nav.navigate('dr-verification')
      },
    },
    {
      key: 'documents',
      title: 'Documents',
      detail: needed ? `${uploaded} of ${documents.length} uploaded · certificates and photo ID` : `All ${documents.length} uploaded`,
      done: needed === 0 && !has('documents'),
      Icon: FileText,
      open: () => {
        pendingStep = 2
        nav.navigate('dr-verification')
      },
    },
    {
      key: 'qualifications',
      title: 'Qualifications',
      detail: 'Degree, college and years',
      done: !has('qualifications'),
      Icon: Award,
      open: () => nav.navigate('dr-professional-info'),
    },
    {
      key: 'clinic',
      title: 'Clinic address',
      detail: address?.trim() ? address : 'Where patients visit you for in-person consultations',
      done: Boolean(address?.trim()),
      Icon: MapPin,
      open: () => nav.navigate('dr-clinic'),
    },
    {
      // Its own step: the weekly days and hours patients book from (the Edit schedule screen).
      key: 'timings',
      title: 'Consultation timings',
      detail: workingDays ? `${workingDays} working day${workingDays > 1 ? 's' : ''} set` : 'The days and hours patients can book you',
      done: workingDays > 0,
      Icon: Clock,
      open: () => nav.navigate('dr-edit-availability', { from: 'dr-home' }),
    },
    {
      key: 'fees',
      title: 'Consultation fees',
      detail: 'Video, audio and in-person fees',
      done: !has('fees'),
      Icon: IndianRupee,
      open: () => nav.navigate('dr-fees'),
    },
    {
      // Asked now so the first payout isn't held up: finance verifies it alongside the review.
      key: 'bank',
      title: 'Bank account',
      detail: bankFailure
        ? 'Couldn’t be verified · add it again'
        : hasBank
          ? `${bank.name || bank.ifsc} ${bank.account} · ${bank.status === 'verified' ? 'verified' : 'being verified'}`
          : 'Where your consultation earnings are paid',
      done: hasBank && !bankFailure,
      Icon: Landmark,
      open: () => nav.navigate(hasBank && !bankFailure ? 'dr-bank' : 'dr-bank-edit'),
    },
  ]
  return { items, allDone: items.every((i) => i.done) }
}

function ChecklistRows({ items, onOpen }: { items: Item[]; onOpen?: () => void }) {
  return (
    <Div className="gap-2">
      {items.map((i) => (
        <Btn
          key={i.key}
          onPress={() => {
            onOpen?.()
            i.open()
          }}
          accessibilityLabel={`${i.title}${i.done ? ', done' : ', to do'}`}
          className="tap flex-row items-center gap-3 rounded-tile bg-white p-3.5 ring-1 ring-inset ring-ink-100"
        >
          <Span className={`flex-col h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[11px] ${i.done ? 'bg-vital-50' : 'bg-brand-50'}`}>
            {i.done ? <Check className="h-[16px] w-[16px] text-vital-600" strokeWidth={3} /> : <i.Icon className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.2} />}
          </Span>
          <Div className="min-w-0 flex-1 items-start">
            <P className="text-left text-body font-semibold text-ink-900">{i.title}</P>
            <P className="truncate text-left text-caption text-ink-500">{i.detail}</P>
          </Div>
          {i.done ? (
            <Span className="text-caption font-bold text-vital-700">Done</Span>
          ) : (
            <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.4} />
          )}
        </Btn>
      ))}
    </Div>
  )
}

/** Asked once each time the app starts while something is left; and as soon as everything is done, to submit. */
let askedThisSession = false
let askedToSubmit = false

/** Home's registration card (and its sheet). Nothing once the doctor is approved. */
export function RegistrationChecklist() {
  const status = useVerification((s) => s.status)
  const serverStatus = useVerification((s) => s.serverStatus)
  const canSubmit = useVerification((s) => s.canSubmit)
  const expected = useVerification((s) => s.expected)
  const reason = useVerification((s) => s.rejectionReason)
  const resubmit = useVerification((s) => s.resubmit)
  const { items, allDone } = useChecklist()
  const [sheet, setSheet] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const done = items.filter((i) => i.done).length
  const open = LIVE ? canSubmit : status === 'rejected'

  React.useEffect(() => {
    if (!open) return
    if (allDone && !askedToSubmit) {
      // Everything is in: the application only reaches the review team once it is submitted.
      askedToSubmit = true
      setSheet(true)
    } else if (!allDone && !askedThisSession) {
      askedThisSession = true
      setSheet(true)
    }
  }, [open, allDone])

  if (status === 'approved') return null

  const submit = async () => {
    if (!allDone) {
      setSheet(true)
      return
    }
    setSending(true)
    try {
      await resubmit()
      showToast('Submitted for review', 'success', 'Our medical team will verify your documents, usually within 48 hours. We’ll notify you.')
    } catch (e) {
      const details = e instanceof ServiceError && e.field === 'application' ? e.details : null
      showToast('Couldn’t submit yet', 'critical', details?.join(' · ') ?? (e instanceof Error ? e.message : undefined))
    } finally {
      setSending(false)
    }
  }

  /* Sent: the review team has it. */
  if (!open) {
    return (
      <Div className="mx-5 mt-4 flex-row items-start gap-3 rounded-card bg-white p-4 shadow-tile">
        <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[12px] bg-caution-50">
          <Clock className="h-[18px] w-[18px] text-caution-600" strokeWidth={2.2} />
        </Span>
        <Div className="min-w-0 flex-1">
          <P className="text-title-sm text-ink-900">Registration under review</P>
          <P className="mt-0.5 text-body-sm leading-[19px] text-ink-500">
            Our medical team is verifying your documents{expected ? ` and usually responds ${expected}` : ''}. Patients can book you once you’re verified.
          </P>
        </Div>
      </Div>
    )
  }

  const title = serverStatus === 'docs_requested' ? 'Documents requested' : serverStatus === 'rejected' ? 'Apply again' : 'Complete your registration'
  return (
    <>
      <Div className="mx-5 mt-4 overflow-hidden rounded-card bg-white shadow-card">
        <Div className="bg-brand-600 p-4">
          <Div className="flex-row items-center justify-between">
            <P className="text-title-sm text-white">{title}</P>
            <Span className="rounded-chip bg-white/15 px-2.5 py-1 text-caption font-bold text-white">
              {done} of {items.length} done
            </Span>
          </Div>
          <P className="mt-1 text-body-sm leading-[19px] text-white/80">
            {reason && serverStatus !== 'draft' ? reason : 'Patients can book you once your documents are verified. Finish these steps, then submit for review.'}
          </P>
          <Div className="mt-3 h-[5px] w-full overflow-hidden rounded-full bg-white/20">
            <Div className="h-full rounded-full bg-white" style={{ width: `${(done / items.length) * 100}%` }} />
          </Div>
        </Div>
        <Div className="gap-3 p-4">
          <ChecklistRows items={items} />
          <Button onClick={submit} loading={sending} icon={<ShieldCheck className="h-[17px] w-[17px]" strokeWidth={2.3} />}>
            {allDone ? 'Submit for review' : `Continue registration`}
          </Button>
        </Div>
      </Div>

      <ModalSheet
        visible={sheet}
        title={allDone ? 'Ready to submit' : 'Continue your registration'}
        subtitle={allDone ? 'Everything is in. Submit so our medical team can verify you.' : `${done} of ${items.length} done · patients can book you once verified`}
        onClose={() => setSheet(false)}
      >
        <Div className="gap-3 pb-2">
          <ChecklistRows items={items} onOpen={() => setSheet(false)} />
          {allDone ? (
            <Button
              onClick={() => {
                setSheet(false)
                void submit()
              }}
            >
              Submit for review
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setSheet(false)}>
              I’ll do it later
            </Button>
          )}
        </Div>
      </ModalSheet>
    </>
  )
}
