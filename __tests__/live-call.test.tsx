/**
 * The doctor's live call (LiveKit stand-in in test-support/livekit.tsx), and the clinic-visit
 * actions that now reach the server: marking a patient arrived and completing without a
 * prescription.
 */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { livekit, resetLiveKit, updateLiveKit, AudioSession, DisconnectReason, RoomEvent } from '../test-support/livekit';
import { CallRoom, callStatus, useLiveCall } from '../src/call/CallRoom';

const mockPost = jest.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({}));
jest.mock('../src/services/live/http', () => ({ api: { post: (path: string, body?: unknown) => mockPost(path, body), get: jest.fn() } }));

const media = { provider: 'livekit', url: 'wss://rtc.kdcplus.test', roomId: 'KDC-CN-ABCD2345', token: 'doctor-token', expiresAt: '2026-11-23T12:00:00Z' };

let controls: ReturnType<typeof useLiveCall> = null;
function Probe() {
  controls = useLiveCall();
  return <Text>{controls ? (callStatus(controls, 'Arjun Sharma') ?? 'on call') : 'no call'}</Text>;
}

async function mount(mode: 'video' | 'audio' = 'video') {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <CallRoom media={media} mode={mode} code="KDC-AP-9">
        <Probe />
      </CallRoom>,
    );
  });
  return tree;
}
const text = (tree: ReactTestRenderer.ReactTestRenderer) => tree.root.findAllByType(Text).map((t) => t.props.children).join(' ');
const emit = (event: string, ...args: unknown[]) => act(async () => livekit.room.emit(event, ...args));

beforeEach(() => {
  resetLiveKit();
  mockPost.mockClear();
  controls = null;
});

describe('the doctor’s call room', () => {
  it('joins with the server’s credentials and gives the screens live controls', async () => {
    const tree = await mount();
    expect(livekit.roomProps).toMatchObject({ serverUrl: 'wss://rtc.kdcplus.test', token: 'doctor-token', connect: true, video: true });
    expect(AudioSession.startAudioSession).toHaveBeenCalled();
    expect(text(tree)).toContain('Connecting…');
    await emit(RoomEvent.Connected);
    expect(text(tree)).toContain('Waiting for Arjun Sharma to join');

    // The patient joins with their camera on.
    await act(async () =>
      updateLiveKit(() => {
        livekit.remote = [{ identity: 'patient-4' }];
        livekit.cameras = [{ participant: { isLocal: false, identity: 'patient-4' }, publication: { isMuted: false } }];
      }),
    );
    expect(text(tree)).toContain('on call');
    expect(controls?.remoteCamera).toBeTruthy();
    expect(controls?.ownCamera).toBeNull();

    await act(async () => controls!.toggleMic());
    expect(livekit.local.setMicrophoneEnabled).toHaveBeenCalledWith(false);
    await act(async () => controls!.toggleCamera());
    expect(livekit.local.setCameraEnabled).toHaveBeenCalledWith(false);
    // Leaving hands the disconnect to LiveKitRoom (connect off) instead of racing it.
    await act(async () => controls!.leave());
    expect(livekit.roomProps).toMatchObject({ connect: false });
    expect(livekit.room.disconnect).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
    expect(AudioSession.stopAudioSession).toHaveBeenCalled();
  });

  it('reports drops and reconnections, but not leaving on purpose', async () => {
    await mount('audio');
    expect(livekit.roomProps).toMatchObject({ video: false });
    await emit(RoomEvent.Connected);
    await emit(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE);
    expect(mockPost).toHaveBeenLastCalledWith('doctor/consultations/KDC-AP-9/connection', { event: 'dropped' });
    await emit(RoomEvent.Reconnected);
    expect(mockPost).toHaveBeenLastCalledWith('doctor/consultations/KDC-AP-9/connection', { event: 'reconnected' });
    mockPost.mockClear();
    await emit(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED);
    expect(mockPost).not.toHaveBeenCalled();
  });
});

describe('clinic visits and completion on the server', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const flows = require('../src/services/live/flows-schedule') as typeof import('../src/services/live/flows-schedule');
  const { useAppointments } = require('../src/store/appointments') as typeof import('../src/store/appointments');
  const apptId = () => useAppointments.getState().appointments[0].id;

  it('marks the patient arrived on the server, and puts the status back if the server refuses', async () => {
    const id = apptId();
    useAppointments.getState().patch(id, { status: 'upcoming' });
    await expect(flows.markArrived(id)).resolves.toBe(true);
    expect(mockPost).toHaveBeenCalledWith(`doctor/consultations/${id}/arrived`, {});
    expect(useAppointments.getState().appointments[0].status).toBe('waiting');

    useAppointments.getState().patch(id, { status: 'upcoming' });
    mockPost.mockRejectedValueOnce(new Error('Patients can be marked as arrived on the day of the visit.'));
    await expect(flows.markArrived(id)).resolves.toBe(false);
    expect(useAppointments.getState().appointments[0].status).toBe('upcoming');
  });

  it('completes a consultation without a prescription', async () => {
    const id = apptId();
    await expect(flows.completeWithoutPrescription(id)).resolves.toBe(true);
    expect(mockPost).toHaveBeenCalledWith(`doctor/consultations/${id}/complete`, {});
    expect(useAppointments.getState().appointments[0].status).toBe('completed');
  });
});
