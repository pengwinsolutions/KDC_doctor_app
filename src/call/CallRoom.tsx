/**
 * The live consultation call (LiveKit) for the doctor's call screens. CallRoom asks for permissions,
 * starts the audio session and connects; inside it, LiveCallContext gives the screens the live
 * controls, the patient's video and the doctor's own preview. Drops and reconnections are reported
 * to the server. Outside a CallRoom (demo builds, or calls not set up) the context is null.
 */
import React, { createContext, useContext } from 'react';
import { Linking, Platform } from 'react-native';
import {
  AudioSession,
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
  useTracks,
  type TrackReference,
} from '@livekit/react-native';
import { ConnectionQuality, DisconnectReason, RoomEvent, Track } from 'livekit-client';
import { Div, P } from '../components/primitives/index';
import { Screen } from '../components/ui/Screen';
import { Button } from '../components/ui/Button';
import { api } from '../services/live/http';
import type { MediaCredentials } from './media';
import { requestCallPermissions, type CallMode } from './permissions';

export type CallLink = 'connecting' | 'connected' | 'reconnecting' | 'lost';

export interface LiveCallControls {
  link: CallLink;
  /** The doctor's own connection is poor. */
  weak: boolean;
  patientPresent: boolean;
  micOn: boolean;
  cameraOn: boolean;
  speakerOn: boolean;
  toggleMic: () => void;
  toggleCamera: () => void;
  toggleSpeaker: () => void;
  remoteCamera: TrackReference | null;
  ownCamera: TrackReference | null;
  /** Leaves the call (LiveKitRoom disconnects once); the consultation is ended on the server separately. */
  leave: () => void;
}

export const LiveCallContext = createContext<LiveCallControls | null>(null);
export const useLiveCall = () => useContext(LiveCallContext);

const reportConnection = (code: string, event: 'dropped' | 'reconnected') =>
  api.post(`doctor/consultations/${encodeURIComponent(code)}/connection`, { event }).catch(() => undefined);

export function CallRoom({ media, mode, code, children }: { media: MediaCredentials; mode: CallMode; code: string; children: React.ReactNode }) {
  const [permission, setPermission] = React.useState<'checking' | 'granted' | 'denied' | 'skipped'>('checking');
  const [attempt, setAttempt] = React.useState(0);
  // LiveKitRoom owns the connection; leaving turns this off and it disconnects exactly once.
  const [connect, setConnect] = React.useState(true);
  React.useEffect(() => {
    let live = true;
    requestCallPermissions(mode).then(
      (p) => live && setPermission(p),
      () => live && setPermission('denied'),
    );
    return () => {
      live = false;
    };
  }, [mode, attempt]);

  React.useEffect(() => {
    if (permission !== 'granted') return;
    void AudioSession.startAudioSession();
    return () => {
      void AudioSession.stopAudioSession();
    };
  }, [permission]);

  // The doctor can still write notes and prescribe without the call.
  if (permission === 'skipped') return <>{children}</>;
  if (permission === 'checking') return <CallMessage title="Getting the call ready…" />;
  if (permission === 'denied') {
    return (
      <CallMessage
        title={mode === 'video' ? 'Camera and microphone are off' : 'Microphone is off'}
        body={`KDC+ needs ${mode === 'video' ? 'the camera and microphone' : 'the microphone'} for the consultation. Allow ${mode === 'video' ? 'them' : 'it'} in Settings, then try again.`}
        actions={[
          { label: 'Open Settings', onClick: () => void Linking.openSettings() },
          { label: 'Try again', onClick: () => setAttempt((n) => n + 1), variant: 'tertiary' },
          { label: 'Continue without the call', onClick: () => setPermission('skipped'), variant: 'tertiary' },
        ]}
      />
    );
  }
  return (
    <LiveKitRoom serverUrl={media.url} token={media.token} connect={connect} audio video={mode === 'video'} options={{ adaptiveStream: { pixelDensity: 'screen' }, dynacast: true }}>
      <Bridge mode={mode} code={code} onLeave={() => setConnect(false)}>
        {children}
      </Bridge>
    </LiveKitRoom>
  );
}

/** Inside the room: turns LiveKit's state into LiveCallControls for the screens. */
function Bridge({ mode, code, onLeave, children }: { mode: CallMode; code: string; onLeave: () => void; children: React.ReactNode }) {
  const room = useRoomContext();
  const [link, setLink] = React.useState<CallLink>('connecting');
  const [quality, setQuality] = React.useState<ConnectionQuality>(ConnectionQuality.Unknown);
  // A phone call is held to the ear; a video call is watched, so it's on the speaker.
  const [speakerOn, setSpeakerOn] = React.useState(mode === 'video');

  React.useEffect(() => {
    const onConnected = () => setLink('connected');
    const onReconnecting = () => setLink('reconnecting');
    const onReconnected = () => {
      setLink('connected');
      void reportConnection(code, 'reconnected');
    };
    const onDisconnected = (reason?: DisconnectReason) => {
      if (reason === DisconnectReason.CLIENT_INITIATED) return;
      setLink('lost');
      void reportConnection(code, 'dropped');
    };
    const onQuality = (q: ConnectionQuality, p: { isLocal?: boolean }) => p.isLocal && setQuality(q);
    room.on(RoomEvent.Connected, onConnected);
    room.on(RoomEvent.Reconnecting, onReconnecting);
    room.on(RoomEvent.Reconnected, onReconnected);
    room.on(RoomEvent.Disconnected, onDisconnected);
    room.on(RoomEvent.ConnectionQualityChanged, onQuality);
    return () => {
      room.off(RoomEvent.Connected, onConnected);
      room.off(RoomEvent.Reconnecting, onReconnecting);
      room.off(RoomEvent.Reconnected, onReconnected);
      room.off(RoomEvent.Disconnected, onDisconnected);
      room.off(RoomEvent.ConnectionQualityChanged, onQuality);
    };
  }, [room, code]);

  React.useEffect(() => {
    const output = Platform.OS === 'ios' ? (speakerOn ? 'force_speaker' : 'default') : speakerOn ? 'speaker' : 'earpiece';
    void AudioSession.selectAudioOutput(output).catch(() => undefined);
  }, [speakerOn]);

  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const patientPresent = useRemoteParticipants().length > 0;
  const cameras = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const pick = (local: boolean) => {
    const t = cameras.find((c) => c.participant.isLocal === local && isTrackReference(c) && !c.publication.isMuted);
    return t && isTrackReference(t) ? t : null;
  };

  const value: LiveCallControls = {
    link,
    weak: quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost,
    patientPresent,
    micOn: isMicrophoneEnabled,
    cameraOn: isCameraEnabled,
    speakerOn,
    toggleMic: () => void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled),
    toggleCamera: () => void localParticipant.setCameraEnabled(!isCameraEnabled),
    toggleSpeaker: () => setSpeakerOn((s) => !s),
    remoteCamera: pick(false),
    ownCamera: pick(true),
    // Not room.disconnect(): a second, competing teardown left LiveKit's keep-alive running.
    leave: onLeave,
  };
  return <LiveCallContext.Provider value={value}>{children}</LiveCallContext.Provider>;
}

/** A video track filling its box (the patient), or the doctor's mirrored preview. */
export function CallVideo({ track, mirror, style }: { track: TrackReference; mirror?: boolean; style?: object }) {
  return <VideoTrack trackRef={track} objectFit="cover" mirror={mirror} zOrder={mirror ? 1 : 0} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, ...style }} />;
}

/** What the patient's side of the call shows when there's no video of them. */
export function callStatus(call: LiveCallControls, patientName: string): string | null {
  if (call.link === 'reconnecting' || call.link === 'lost') return 'Reconnecting…';
  if (call.link === 'connecting') return 'Connecting…';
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
