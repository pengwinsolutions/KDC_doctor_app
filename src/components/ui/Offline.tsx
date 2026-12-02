/**
 * No internet, over the whole app (store/connectivity.ts).
 *
 * - Anywhere else: a full-screen offline state (the design of the D08 Offline state) with
 *   "Try again". It goes away by itself when the connection returns.
 * - On a live call: never cover the call (it reconnects by itself); a slim banner instead.
 * - A connection that drops for a moment (switching Wi-Fi to mobile data) shows nothing.
 */
import React from 'react'
import { View } from 'react-native'
import { Div, P } from '../primitives/index'
import { RefreshCw, WifiOff } from '../primitives/icons'
import { recheckConnectivity, useConnectivity } from '../../store/connectivity'
import { Button } from './Button'
import { StateBlock } from './Feedback'
import { Loader } from './Loader'
import { Logo } from './Logo'
import { DEVICE } from './Screen'

/** Offline this long before anything shows. */
export const OFFLINE_GRACE_MS = 600

function useOfflineShown(): boolean {
  const offline = useConnectivity((s) => s.status === 'offline')
  const [shown, setShown] = React.useState(false)
  React.useEffect(() => {
    if (!offline) {
      setShown(false)
      return
    }
    const t = setTimeout(() => setShown(true), OFFLINE_GRACE_MS)
    return () => clearTimeout(t)
  }, [offline])
  return offline && shown
}

export function OfflineScreenOverlay() {
  const checking = useConnectivity((s) => s.checking)
  return (
    <View
      testID="offline-overlay"
      accessibilityViewIsModal
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 90 }}
    >
      <Div className="flex-1 flex-col justify-center bg-canvas" style={{ paddingTop: DEVICE.safeTop, paddingBottom: DEVICE.safeBottom + 72 }}>
        <StateBlock
          tone="brand"
          icon={<WifiOff className="h-[31px] w-[31px]" strokeWidth={1.8} />}
          title="You’re offline"
          body="Check your Wi‑Fi or mobile data. We’ll reconnect automatically."
          primary={
            <Button
              loading={checking}
              icon={<RefreshCw className="h-[17px] w-[17px]" strokeWidth={2.3} />}
              onClick={() => void recheckConnectivity()}
            >
              Try again
            </Button>
          }
        />
      </Div>
      <Div className="absolute inset-x-0 bottom-0 flex-col items-center" style={{ paddingBottom: DEVICE.safeBottom + 24 }}>
        <Logo variant="wordmark" width={52} className="opacity-35" />
      </Div>
    </View>
  )
}

/** On a call: a slim strip under the status bar that never takes a tap from the call controls. */
export function OfflineCallBanner() {
  return (
    <View
      testID="offline-banner"
      pointerEvents="none"
      style={{ position: 'absolute', left: 16, right: 16, top: DEVICE.safeTop + 8, zIndex: 90, alignItems: 'center' }}
    >
      <Div className="flex-row items-center gap-2 rounded-chip bg-ink-900/90 px-3.5 py-2" accessibilityRole="alert">
        <WifiOff className="h-[14px] w-[14px] text-white" strokeWidth={2.3} />
        <P className="text-body-sm font-semibold text-white">No internet — trying to reconnect</P>
        <Loader size="sm" color="#FFFFFF" />
      </Div>
    </View>
  )
}

export function OfflineHost({ onCall = false }: { onCall?: boolean }) {
  const shown = useOfflineShown()
  if (!shown) return null
  return onCall ? <OfflineCallBanner /> : <OfflineScreenOverlay />
}
