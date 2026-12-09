import { Btn, Div, P, Span } from '../primitives/index'
import React from 'react'
import { ChevronRight, FileText, Paperclip } from '../primitives/icons'
import { Card } from '../ui/Display'
import { LIVE } from '../../services/config'
import { openFile } from '../../store/fileViewer'
import { markVisitReportViewed, useVisitReports, visitReportPath } from '../../store/visitReports'

const KIND: Record<string, string> = { report: 'Test report', prescription: 'Old prescription', other: 'Document' }

const sharedOn = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/**
 * Live: "Reports for this visit": what the patient shared for this appointment, newest last.
 * New (unopened) ones are marked; opening one tells the patient it was seen. Nothing renders
 * when the patient shared none.
 */
export function VisitReportsCard({ code }: { code: string }) {
  const reports = useVisitReports((s) => s.byAppt[code])
  if (!LIVE || !reports?.length) return null
  const unseen = reports.filter((r) => !r.viewed).length
  const open = (id: number, title: string) => {
    markVisitReportViewed(code, id)
    void openFile(visitReportPath(code, id), title)
  }
  return (
    <Card elevation="tile">
      <Div className="mb-2 flex-row items-center justify-between gap-2">
        <Div className="flex-row items-center gap-1.5">
          <Paperclip className="h-[13px] w-[13px] text-ink-500" strokeWidth={2.3} />
          <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Reports from the patient</P>
        </Div>
        {unseen > 0 && (
          <Span className="rounded-full bg-brand-600 px-2 py-[2px] text-[10px] font-bold text-white">{unseen} new</Span>
        )}
      </Div>
      <Div className="gap-1.5">
        {reports.map((r) => (
          <Btn
            key={r.id}
            onPress={() => open(r.id, r.title)}
            accessibilityLabel={`Open ${r.title}`}
            className="tap flex-row items-center gap-3 rounded-tile px-3 py-2.5 text-left bg-ink-50/80"
          >
            <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-white">
              <FileText className="h-[15px] w-[15px] text-brand-600" strokeWidth={2.1} />
            </Span>
            <Div className="min-w-0 flex-1">
              <Div className="flex-row items-center gap-1.5">
                <P className="min-w-0 flex-shrink truncate text-body font-semibold text-ink-900">{r.title}</P>
                {!r.viewed && <Span className="h-[7px] w-[7px] shrink-0 rounded-full bg-brand-500" />}
              </Div>
              <P className="truncate text-caption text-ink-400">
                {KIND[r.kind] ?? 'Document'} · shared {sharedOn(r.sharedAt)}
              </P>
            </Div>
            <ChevronRight className="h-[16px] w-[16px] shrink-0 text-ink-300" />
          </Btn>
        ))}
      </Div>
    </Card>
  )
}
