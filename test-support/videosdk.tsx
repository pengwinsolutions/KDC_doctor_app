/**
 * A stand-in for '@videosdk.live/react-native-sdk' in Jest (the real SDK needs its native
 * modules). Tests drive it: `videosdk.fire('onRoomJoined')`, `updateVideoSdk(() => { ... })` to
 * change participants / streams / mute state, and check the spies. Reset with `resetVideoSdk()`.
 */
import React from 'react'

type Handler = (...args: unknown[]) => void

/* Like the real hooks, the stand-in's hooks re-render when the call's state changes. */
const subscribers = new Set<() => void>()
let version = 0
const useVersion = () =>
  React.useSyncExternalStore(
    (notify) => {
      subscribers.add(notify)
      return () => void subscribers.delete(notify)
    },
    () => version,
  )

/** Changes the call's state and re-renders, as the SDK would. Wrap in act(). */
export function updateVideoSdk(change: () => void) {
  change()
  version++
  subscribers.forEach((notify) => notify())
}

const stream = (participantId: string) => ({ id: `${participantId}-cam`, kind: 'video', participantId, track: { id: `${participantId}-track` } })

export const videosdk = {
  providerProps: null as Record<string, unknown> | null,
  /** The latest callbacks the app passed to useRoom. */
  handlers: {} as Record<string, Handler | undefined>,
  localId: 'doctor-1',
  /** Remote participants: id → camera on. */
  remote: new Map<string, boolean>(),
  micOn: true,
  camOn: true,
  mics: [
    { deviceId: 'SPEAKER_PHONE', label: 'Speaker' },
    { deviceId: 'EARPIECE', label: 'Earpiece' },
  ],
  leave: jest.fn(async () => undefined),
  toggleMic: jest.fn(async () => undefined),
  toggleCam: jest.fn(async () => undefined),
  changeCam: jest.fn(async (_device?: string) => undefined),
  changeMic: jest.fn(async (_device?: string) => undefined),
  /** Calls one of the app's useRoom callbacks, as the SDK would. Wrap in act(). */
  fire: (name: string, ...args: unknown[]) => videosdk.handlers[name]?.(...args),
  stream,
}

export function resetVideoSdk() {
  videosdk.providerProps = null
  videosdk.handlers = {}
  videosdk.remote = new Map()
  videosdk.micOn = true
  videosdk.camOn = true
  for (const f of [videosdk.leave, videosdk.toggleMic, videosdk.toggleCam, videosdk.changeCam, videosdk.changeMic]) f.mockClear()
}

export const Constants = { leaveReason: { WEBSOCKET_DISCONNECTED: 4001, MANUAL_LEAVE_CALLED: 1, WEBSOCKET_CONNECTION_ATTEMPTS_EXHAUSTED: 4002, JOIN_ROOM_FAILED: 4003 } }

/** The module '@videosdk.live/react-native-sdk' as the app uses it. */
export const sdk = {
  Constants,
  RoomProvider: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) => {
    videosdk.providerProps = props
    return <>{children}</>
  },
  RTCView: (props: Record<string, unknown>) => React.createElement('RTCView', props),
  MediaStream: class {
    constructor(private tracks: { id: string }[]) {}
    toURL() {
      return `stream:${this.tracks.map((t) => t.id).join(',')}`
    }
  },
  useRoom: (handlers: Record<string, Handler> = {}) => {
    useVersion()
    videosdk.handlers = handlers
    const participants = new Map<string, object>([[videosdk.localId, { id: videosdk.localId }], ...[...videosdk.remote.keys()].map((id) => [id, { id }] as [string, object])])
    return {
      localParticipant: { id: videosdk.localId },
      participants,
      isMicEnabled: videosdk.micOn,
      isCamEnabled: videosdk.camOn,
      leave: videosdk.leave,
      toggleMic: videosdk.toggleMic,
      toggleCam: videosdk.toggleCam,
      changeCam: videosdk.changeCam,
      changeMic: videosdk.changeMic,
    }
  },
  useParticipant: (id: string) => {
    useVersion()
    const local = id === videosdk.localId
    const webcamOn = local ? videosdk.camOn : (videosdk.remote.get(id) ?? false)
    return { webcamOn, webcamStream: id && webcamOn ? stream(id) : undefined, isLocal: local }
  },
  useMediaDevice: () => ({ getMics: async () => videosdk.mics }),
}
