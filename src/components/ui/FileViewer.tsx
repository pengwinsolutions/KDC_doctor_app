/**
 * Shows the file `openFile` asked for (store/fileViewer.ts), over whichever screen is open.
 *
 * - Images (photos of documents, scanned reports) show in the app on both platforms.
 * - Other files (PDFs): on iOS the share sheet hands the file itself to Files, Books or a
 *   PDF app. Android needs a native file-viewer module this build doesn't have, so it says so.
 */
import React from 'react'
import { Image, Modal as RNModal, Platform, Share } from 'react-native'
import { Div, P } from '../primitives/index'
import { AlertTriangle, FileText, X } from '../primitives/icons'
import { Button, IconButton } from './Button'
import { FrameBox } from './DeviceFrame'
import { LoadingState, StateBlock } from './Feedback'
import { DEVICE } from './Screen'
import { useFileViewer, viewOf } from '../../store/fileViewer'

const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
const kindLabel = (mime: string) => (mime === 'application/pdf' ? 'PDF' : mime.split('/')[1]?.toUpperCase() ?? 'File')

export function FileViewerHost() {
  const request = useFileViewer((s) => s.request)
  const status = useFileViewer((s) => s.status)
  const file = useFileViewer((s) => s.file)
  const error = useFileViewer((s) => s.error)
  const close = useFileViewer((s) => s.close)
  const retry = useFileViewer((s) => s.retry)
  if (!request) return null
  const view = file ? viewOf(file.mime, Platform.OS) : null
  const share = () => {
    if (file) void Share.share({ url: file.dataUri, title: request.title }).catch(() => undefined)
  }

  return (
    <RNModal visible transparent={false} animationType="slide" statusBarTranslucent onRequestClose={close}>
      <FrameBox>
        <Div className={`flex-1 ${view === 'image' ? 'bg-black' : 'bg-canvas'}`}>
          <Div className="flex-row items-center gap-3 px-5 pb-3" style={{ paddingTop: DEVICE.safeTop + 8 }}>
            <P className={`min-w-0 flex-1 truncate text-title-sm ${view === 'image' ? 'text-white' : 'text-ink-900'}`}>{request.title}</P>
            <IconButton size={36} label="Close" onClick={close}>
              <X className={`h-[17px] w-[17px] ${view === 'image' ? 'text-white' : 'text-ink-700'}`} strokeWidth={2.4} />
            </IconButton>
          </Div>
          <Div className="flex-1 items-center justify-center" style={{ paddingBottom: DEVICE.safeBottom }}>
            {status === 'loading' && <LoadingState label="Opening the file…" />}
            {status === 'error' && (
              <StateBlock
                tone="critical"
                icon={<AlertTriangle className="h-[22px] w-[22px] text-critical-600" strokeWidth={2.2} />}
                title="Couldn’t open the file"
                body={error ?? undefined}
                primary={<Button onClick={() => void retry()}>Try again</Button>}
              />
            )}
            {status === 'ready' && file && view === 'image' && (
              <Image source={{ uri: file.dataUri }} resizeMode="contain" style={{ width: '100%', height: '100%' }} accessibilityLabel={request.title} />
            )}
            {status === 'ready' && file && view !== 'image' && (
              <StateBlock
                tone="brand"
                icon={<FileText className="h-[26px] w-[26px] text-brand-600" strokeWidth={2} />}
                title={`${kindLabel(file.mime)} · ${sizeLabel(file.sizeBytes)}`}
                body={
                  view === 'share'
                    ? 'Open it in Files, Books or another app to read it.'
                    : 'This file type can’t be shown on Android in this version of the app yet. Images open here; PDFs need an update.'
                }
                primary={view === 'share' ? <Button onClick={share}>Open in…</Button> : undefined}
              />
            )}
          </Div>
        </Div>
      </FrameBox>
    </RNModal>
  )
}
