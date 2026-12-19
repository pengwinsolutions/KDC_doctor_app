import { Btn, Div, P, Span } from '../primitives/index'
import React from 'react'
import { AlertTriangle, ChevronRight, Droplet, FileText, FolderOpen } from '../primitives/icons'
import { Card, KeyValue, MetaChip, StatusBadge } from '../ui/Display'
import { Loader } from '../ui/Loader'
import { Screen } from '../ui/Screen'
import { ScreenHeader } from '../ui/Nav'
import { MODE, PatientAvatar, PatientMeta, ReportCard } from './index'
import { VisitReportsCard } from './VisitReports'
import { useNav } from '../../navigation/navigation'
import { LIVE } from '../../services/config'
import { loadPatient, patientDocumentPath } from '../../services/live/sync-records'
import { useCurrentAppointment, useCurrentPatient } from '../../store/context'
import { openFile } from '../../store/fileViewer'
import { usePrescriptions } from '../../store/prescriptions'
import { useRecords } from '../../store/records'
import { useSelection } from '../../store/selection'

/** A previous prescription as listed on the call's patient page. */
export interface PastRx {
  id: string
  date: string
  diagnosis: string[]
  cancelled: boolean
}

/**
 * Opened from a call: the patient's whole record on one page (profile, this visit, safety facts,
 * reports, previous prescriptions, past visits and documents). Back returns to the call, which
 * keeps running. Lists with nothing in them aren't shown.
 */
export function CallPatientScreen() {
  const nav = useNav()
  const p = useCurrentPatient()
  const appt = useCurrentAppointment()
  const reports = useRecords((st) => st.reports).filter((r) => r.patientId === p.id)
  const history = useRecords((st) => st.history).filter((h) => h.patientId === p.id && h.id !== `h-${appt.id}`)
  const demoRx = usePrescriptions((st) => st.summaries)
  const past: PastRx[] = LIVE
    ? (p.prescriptions ?? [])
    : demoRx.filter((r) => r.patientId === p.id).map((r) => ({ id: r.id, date: r.date, diagnosis: [r.title], cancelled: r.status === 'cancelled' }))
  const [state, setState] = React.useState<'loading' | 'ready' | 'failed'>(LIVE ? 'loading' : 'ready')
  React.useEffect(() => {
    if (!LIVE || !p.id) return
    let alive = true
    // Read on open (logged on the server), so reports released meanwhile show.
    loadPatient(p.id).then(
      () => alive && setState('ready'),
      () => alive && setState('failed'),
    )
    return () => {
      alive = false
    }
  }, [p.id])
  const openRx = (id: string) => {
    useSelection.getState().select({ viewRxId: id })
    nav.navigate('dr-rx-review')
  }
  const documents = p.documentFiles ?? []

  return (
    <Screen background="bg-canvas">
      <ScreenHeader title="Patient details" subtitle="The call continues in the background" onBack={nav.back} />

      <Div className="flex-1 gap-3 px-5 pb-[40px] pt-4">
        <Card elevation="tile">
          <Div className="flex-row items-center gap-3.5">
            <PatientAvatar patient={p} size={60} />
            <Div className="min-w-0 flex-1">
              <P className="truncate text-title-md text-ink-900">{p.name}</P>
              <PatientMeta patient={p} />
            </Div>
            {p.blood && p.blood !== '—' ? (
              <MetaChip className="!bg-critical-50 !text-critical-700">
                <Droplet className="h-[11px] w-[11px]" /> {p.blood}
              </MetaChip>
            ) : null}
          </Div>
          <Div className="mt-3">
            {p.mobileMasked ? <KeyValue label="Mobile" value={p.mobileMasked} /> : null}
            {p.city ? <KeyValue label="City" value={p.city} /> : null}
            {p.since ? <KeyValue label="Patient since" value={p.since} /> : null}
            <KeyValue label="Consultations with you" value={String(p.consults)} />
            {p.lastConsult && p.lastConsult !== '—' ? <KeyValue label="Last consultation" value={p.lastConsult} /> : null}
            {p.nextAppointment ? <KeyValue label="Next appointment" value={p.nextAppointment} tone="success" /> : null}
          </Div>
        </Card>

        {appt.id ? (
          <Card elevation="tile">
            <Title>This consultation</Title>
            <KeyValue label="Type" value={MODE[appt.mode].full} />
            <KeyValue label="Time" value={[appt.date, appt.time].filter(Boolean).join(' · ')} />
            {appt.reason ? <P className="mt-2 text-body leading-[21px] text-ink-800">{appt.reason}</P> : null}
          </Card>
        ) : null}

        <Card elevation="tile" className={p.allergies.length ? '!bg-critical-50' : ''}>
          <Div className="flex-row items-center gap-2">
            {p.allergies.length ? <AlertTriangle className="h-[14px] w-[14px] text-critical-600" strokeWidth={2.3} /> : null}
            <P className={`text-[11px] font-bold uppercase tracking-[.08em] ${p.allergies.length ? 'text-critical-700' : 'text-ink-500'}`}>Allergies</P>
          </Div>
          <P className={`mt-1.5 text-body ${p.allergies.length ? 'font-semibold text-critical-700' : 'text-ink-400'}`}>{p.allergies.length ? p.allergies.join(', ') : 'None recorded'}</P>
        </Card>

        <Card elevation="tile">
          <Facts label="Conditions" items={p.conditions} />
          <Div className="mt-3">
            <Facts label="Current medicines" items={p.medications ?? []} />
          </Div>
        </Card>

        {state === 'loading' ? (
          <Div className="items-center py-3">
            <Loader size="md" />
          </Div>
        ) : null}
        {state === 'failed' ? <P className="px-1 text-caption leading-[17px] text-critical-600">The full record couldn’t be loaded. Go back and open it again.</P> : null}

        {appt.id ? <VisitReportsCard code={appt.id} /> : null}

        {reports.length > 0 && (
          <Div>
            <Title>Lab reports</Title>
            <Div className="gap-2">
              {reports.map((r) => (
                <ReportCard
                  key={r.id}
                  report={r}
                  onClick={() => {
                    useSelection.getState().select({ reportId: r.id, patientId: p.id })
                    nav.navigate(r.status === 'pending' ? 'dr-st-report-unavailable' : 'dr-report-detail')
                  }}
                />
              ))}
            </Div>
          </Div>
        )}

        {past.length > 0 && (
          <Div>
            <Title>Previous prescriptions</Title>
            <Div className="gap-2">
              {past.map((rx) => (
                <Row key={rx.id} Icon={FileText} title={rx.diagnosis.filter(Boolean).join(', ') || 'Prescription'} sub={[rx.date, rx.id].filter(Boolean).join(' · ')} badge={rx.cancelled ? 'Withdrawn' : undefined} onPress={() => openRx(rx.id)} />
              ))}
            </Div>
          </Div>
        )}

        {history.length > 0 && (
          <Div>
            <Title>Past consultations</Title>
            <Div className="gap-2">
              {history.map((h) => (
                <Card key={h.id} elevation="tile">
                  <Div className="flex-row items-center justify-between gap-2">
                    <P className="text-body-lg font-semibold text-ink-900">{h.date}</P>
                    <P className="text-caption text-ink-500">{[MODE[h.mode].full, h.duration].join(' · ')}</P>
                  </Div>
                  <P className="mt-1.5 text-body leading-[21px] text-ink-800">{h.summary}</P>
                  {h.rxId ? (
                    <Btn onPress={() => openRx(h.rxId)} className="tap mt-2 flex-row items-center gap-1">
                      <Span className="text-caption font-bold text-brand-600">Prescription {h.rxId}</Span>
                      <ChevronRight className="h-[13px] w-[13px] text-brand-600" strokeWidth={2.4} />
                    </Btn>
                  ) : null}
                </Card>
              ))}
            </Div>
          </Div>
        )}

        {documents.length > 0 && (
          <Div>
            <Title>Documents from the patient</Title>
            <Div className="gap-2">
              {documents.map((d) => (
                <Row key={d.id} Icon={FolderOpen} title={d.title} sub={[d.kind, d.date].filter(Boolean).join(' · ')} onPress={() => void openFile(patientDocumentPath(p.id, d.id), d.title)} />
              ))}
            </Div>
          </Div>
        )}
      </Div>
    </Screen>
  )
}

const Title = ({ children }: { children: React.ReactNode }) => <P className="mb-2 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">{children}</P>

function Facts({ label, items }: { label: string; items: string[] }) {
  return (
    <Div>
      <P className="mb-1 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">{label}</P>
      <P className={`text-body leading-[21px] ${items.length ? 'text-ink-800' : 'text-ink-400'}`}>{items.length ? items.join(', ') : 'None recorded'}</P>
    </Div>
  )
}

function Row({ Icon, title, sub, badge, onPress }: { Icon: typeof FileText; title: string; sub: string; badge?: string; onPress: () => void }) {
  return (
    <Btn onPress={onPress} className="tap flex-row w-full items-center gap-3 rounded-tile bg-white px-3.5 py-3 text-left shadow-tile">
      <Icon className="h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.1} />
      <Span className="min-w-0 flex-1">
        <Span className="block truncate text-body-lg text-ink-900">{title}</Span>
        <Span className="block truncate text-caption text-ink-400">{sub}</Span>
      </Span>
      {badge ? <StatusBadge tone="neutral">{badge}</StatusBadge> : null}
      <ChevronRight className="h-[16px] w-[16px] shrink-0 text-ink-300" />
    </Btn>
  )
}
