/**
 * The live consultation call (VideoSDK) for the doctor's call screens. CallRoom asks for
 * permissions and joins the room; inside it, LiveCallContext gives the screens the live controls,
 * the patient's video and the doctor's own preview. Drops and reconnections are reported to the
 * server. Outside a CallRoom (demo builds, or calls not set up) the context is null.
 */
import React, { createContext, useContext } from 'react';
import { Linking } from 'react-native';
import { Constants, MediaStream, RTCView, RoomProvider, useMediaDevice, useParticipant, useRoom } from '@videosdk.live/react-native-sdk';
import { Div, P } from '../components/primitives/index';
import { Screen } from '../components/ui/Screen';
import { Button } from '../components/ui/Button';
import { api } from '../services/live/http';
import type { MediaCredentials } from './media';
import { requestCallPermissions, type CallMode } from './permissions';

/** A participant's camera stream (the SDK doesn't export its RTCStream class by name). */
export type RTCStream = NonNullable<ReturnType<typeof useParticipant>['webcamStream']>;

export type CallLink = 'connecting' | 'connected' | 'reconnecting' | 'lost';

export interface LiveCallControls {
  link: CallLink;
  /** The doctor's own connection is poor. */
  weak: boolean;
  patientPresent: boolean;
  /** The patient was in the call and has left it (they can come back). */
  patientLeft: boolean;
  micOn: boolean;
  cameraOn: boolean;
  speakerOn: boolean;
  /**
   * Video calls only. VideoSDK tokens can't stop a participant publishing video, so an audio
   * consultation joins with the camera off and the screens must not offer a camera toggle.
   */
  videoAllowed: boolean;
  toggleMic: () => void;
  toggleCamera: () => void;
  toggleSpeaker: () => void;
  /** Front ↔ back camera. */
  switchCamera: () => void;
  remoteCamera: RTCStream | null;
  ownCamera: RTCStream | null;
  /** Leaves the call (once); the consultation is ended on the server separately. */
  leave: () => void;
}

export const LiveCallContext = createContext<LiveCallControls | null>(null);
export const useLiveCall = () => useContext(LiveCallContext);

const reportConnection = (code: string, event: 'dropped' | 'reconnected') =>
  api.post(`doctor/consultations/${encodeURIComponent(code)}/connection`, { event }).catch(() => undefined);

/** How often a call-quality sample is sent while the patient is on the call. */
export const QUALITY_SAMPLE_MS = 45_000;

type StreamStats = { rtt?: number; totalPackets?: number; packetsLost?: number };
export type PacketCount = { lost: number; total: number };

/**
 * One call-quality sample from the SDK's stats for the patient's incoming streams: packet loss
 * since the previous sample (the counters are cumulative) and the round-trip time. Null when
 * there's nothing to measure yet.
 */
export function qualitySample(prev: PacketCount | null, stats: StreamStats[]): { sample: { packetLossPct: number; latencyMs: number } | null; count: PacketCount } {
  const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);
  const count = stats.reduce((c, x) => ({ lost: c.lost + num(x.packetsLost), total: c.total + num(x.totalPackets) }), { lost: 0, total: 0 });
  // A counter that went down (a stream restarted) starts a fresh window.
  const base = prev && count.total >= prev.total && count.lost >= prev.lost ? prev : { lost: 0, total: 0 };
  const lost = count.lost - base.lost;
  const total = count.total - base.total;
  const rtts = stats.map((x) => num(x.rtt)).filter((r) => r > 0);
  if (total <= 0 && !rtts.length) return { sample: null, count };
  const packetLossPct = total > 0 ? Math.min(100, Math.round((lost / (total + lost)) * 10000) / 100) : 0;
  const latencyMs = rtts.length ? Math.min(10000, Math.round(Math.max(...rtts))) : 0;
  return { sample: { packetLossPct, latencyMs }, count };
}

export function CallRoom({ media, mode, code, name, children }: { media: MediaCredentials; mode: CallMode; code: string; name: string; children: React.ReactNode }) {
  // The server says whether this call sends video; the screen's own mode is the fallback.
  const callMode: CallMode = media.mode ?? mode;
  const [permission, setPermission] = React.useState<'checking' | 'granted' | 'denied' | 'skipped'>('checking');
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    requestCallPermissions(callMode).then(
      (p) => live && setPermission(p),
      () => live && setPermission('denied'),
    );
    return () => {
      live = false;
    };
  }, [callMode, attempt]);

  // The doctor can still write notes and prescribe without the call.
  if (permission === 'skipped') return <>{children}</>;
  if (permission === 'checking') return <CallMessage title="Getting the call ready…" />;
  if (permission === 'denied') {
    return (
      <CallMessage
        title={callMode === 'video' ? 'Camera and microphone are off' : 'Microphone is off'}
        body={`KDC+ needs ${callMode === 'video' ? 'the camera and microphone' : 'the microphone'} for the consultation. Allow ${callMode === 'video' ? 'them' : 'it'} in Settings, then try again.`}
        actions={[
          { label: 'Open Settings', onClick: () => void Linking.openSettings() },
          { label: 'Try again', onClick: () => setAttempt((n) => n + 1), variant: 'tertiary' },
          { label: 'Continue without the call', onClick: () => setPermission('skipped'), variant: 'tertiary' },
        ]}
      />
    );
  }
  return (
    <RoomProvider
      config={{
        roomId: media.roomId,
        participantId: media.participantId,
        participantName: name || 'Doctor',
        micEnabled: true,
        camEnabled: callMode === 'video',
        defaultCamera: 'front',
      }}
      token={media.token}
      joinWithoutUserInteraction
    >
      <Bridge mode={callMode} code={code}>
        {children}
      </Bridge>
    </RoomProvider>
  );
}

const isSpeaker = (d: { deviceId: string; label?: string }) => /speaker/i.test(`${d.deviceId} ${d.label ?? ''}`);
const isHeadset = (d: { deviceId: string; label?: string }) => /bluetooth|wired|headset|headphone/i.test(`${d.deviceId} ${d.label ?? ''}`);
const isEarpiece = (d: { deviceId: string; label?: string }) => /earpiece|receiver|iphone/i.test(`${d.deviceId} ${d.label ?? ''}`);

/** Inside the room: turns VideoSDK's state into LiveCallControls for the screens. */
function Bridge({ mode, code, children }: { mode: CallMode; code: string; children: React.ReactNode }) {
  const [link, setLink] = React.useState<CallLink>('connecting');
  const [weak, setWeak] = React.useState(false);
  const [patientLeft, setPatientLeft] = React.useState(false);
  // A phone call is held to the ear; a video call is watched, so it's on the speaker.
  const [speakerOn, setSpeakerOn] = React.useState(mode === 'video');
  const leftOnPurpose = React.useRef(false);
  const reconnecting = React.useRef(false);
  const dropped = React.useRef(false);

  const drop = () => {
    reconnecting.current = false;
    setLink('lost');
    if (dropped.current) return;
    dropped.current = true;
    void reportConnection(code, 'dropped');
  };

  const room = useRoom({
    onRoomJoined: () => {
      dropped.current = false;
      setLink('connected');
    },
    onRoomStateChanged: ({ roomState }) => {
      if (roomState === 'RECONNECTING') {
        reconnecting.current = true;
        setLink('reconnecting');
      } else if (roomState === 'CONNECTED' && reconnecting.current) {
        reconnecting.current = false;
        dropped.current = false;
        setLink('connected');
        void reportConnection(code, 'reconnected');
      } else if (roomState === 'FAILED' && !leftOnPurpose.current) {
        drop();
      }
    },
    onRoomLeft: (reason) => {
      if (leftOnPurpose.current || reason?.code === Constants.leaveReason.MANUAL_LEAVE_CALLED) return;
      drop();
    },
    onParticipantJoined: () => setPatientLeft(false),
    onParticipantLeft: () => setPatientLeft(true),
    onQualityLimitation: ({ state }) => setWeak(state === 'detected'),
  });
  const { getMics } = useMediaDevice();

  // Leaves exactly once: from "Leave"/"End", or when the call screen closes.
  const roomRef = React.useRef(room);
  roomRef.current = room;
  const leave = React.useCallback(() => {
    if (leftOnPurpose.current) return;
    leftOnPurpose.current = true;
    void roomRef.current.leave().catch(() => undefined);
  }, []);
  React.useEffect(() => leave, [leave]);

  // Audio route: the loudspeaker, or a headset / the earpiece. Best effort; the SDK lists the routes.
  React.useEffect(() => {
    if (link !== 'connected') return;
    let live = true;
    getMics()
      .then((devices) => {
        if (!live) return;
        const pick = speakerOn ? devices.find(isSpeaker) : (devices.find(isHeadset) ?? devices.find(isEarpiece));
        if (pick) return roomRef.current.changeMic(pick.deviceId);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [speakerOn, link, getMics]);

  const localId = room.localParticipant?.id ?? '';
  const patientId = [...(room.participants?.keys() ?? [])].find((id) => id !== localId) ?? '';
  const videoAllowed = mode === 'video';
  const own = useParticipant(localId);
  const patient = useParticipant(patientId);

  // Call quality for the admin's history and figures: sampled from the patient's incoming streams.
  const patientRef = React.useRef(patient);
  patientRef.current = patient;
  React.useEffect(() => {
    if (link !== 'connected' || !patientId) return;
    let prev: PacketCount | null = null;
    const tick = async () => {
      const p = patientRef.current as unknown as { getAudioStats?: () => Promise<StreamStats[]>; getVideoStats?: () => Promise<StreamStats[]> };
      if (typeof p.getAudioStats !== 'function') return;
      const [audio, video] = await Promise.all([
        p.getAudioStats().catch(() => []),
        typeof p.getVideoStats === 'function' ? p.getVideoStats().catch(() => []) : Promise.resolve([]),
      ]);
      const { sample, count } = qualitySample(prev, [...(audio ?? []), ...(video ?? [])]);
      prev = count;
      if (sample) await api.post(`doctor/consultations/${encodeURIComponent(code)}/quality`, sample).catch(() => undefined);
    };
    const timer = setInterval(() => void tick().catch(() => undefined), QUALITY_SAMPLE_MS);
    return () => clearInterval(timer);
  }, [link, patientId, code]);

  const value: LiveCallControls = {
    link,
    weak,
    patientPresent: Boolean(patientId),
    patientLeft: !patientId && patientLeft,
    micOn: room.isMicEnabled,
    cameraOn: videoAllowed && room.isCamEnabled,
    speakerOn,
    videoAllowed,
    toggleMic: () => void room.toggleMic().catch(() => undefined),
    toggleCamera: () => void (videoAllowed ? room.toggleCam().catch(() => undefined) : undefined),
    toggleSpeaker: () => setSpeakerOn((s) => !s),
    switchCamera: () => void (videoAllowed ? room.changeCam().catch(() => undefined) : undefined),
    remoteCamera: patientId && patient.webcamOn && patient.webcamStream ? patient.webcamStream : null,
    ownCamera: videoAllowed && localId && room.isCamEnabled && own.webcamStream ? own.webcamStream : null,
    leave,
  };
  return <LiveCallContext.Provider value={value}>{children}</LiveCallContext.Provider>;
}

/**
 * A video stream filling its box. `mirror` for the doctor's own camera; `overlay` for the small
 * tile drawn over the big video (defaults to the mirrored one, as before a swap).
 */
export function CallVideo({ track, mirror, overlay = mirror, style }: { track: RTCStream; mirror?: boolean; overlay?: boolean; style?: object }) {
  const url = React.useMemo(() => new MediaStream([track.track]).toURL(), [track.track]);
  // zOrder applies only before the surface attaches (Android): it's fixed per view, so callers
  // give a swapped video a new key to get a fresh view with the right order.
  return <RTCView streamURL={url} objectFit="cover" setMirror={mirror} zOrder={overlay ? 1 : 0} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, ...style }} />;
}

/** What the patient's side of the call shows when there's no video of them. */
export function callStatus(call: LiveCallControls, patientName: string): string | null {
  if (call.link === 'reconnecting' || call.link === 'lost') return 'Reconnecting…';
  if (call.link === 'connecting') return 'Connecting…';
  if (call.patientLeft) return `${patientName} left the call`;
  if (!call.patientPresent) return `Waiting for ${patientName} to join`;
  return null;
}

function CallMessage({ title, body, actions = [] }: { title: string; body?: string; actions?: { label: string; onClick: () => void; variant?: 'tertiary' }[] }) {
  return (
    <Screen background="bg-ink-900" padTop={false} padBottom={false}>
      <Div className="h-full w-full items-center justify-center px-8">
        <P className="text-center text-title-md text-white">{title}</P>
        {body && <P className="mt-3 text-center text-body-lg leading-[24px] text-white/70">{body}</P>}
        <Div className="mt-8 w-full gap-3">
          {actions.map((a) => (
            <Button key={a.label} variant={a.variant} onClick={a.onClick}>
              {a.label}
            </Button>
          ))}
        </Div>
      </Div>
    </Screen>
  );
}
