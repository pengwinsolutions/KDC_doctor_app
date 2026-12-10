/**
 * The doctor's live call (VideoSDK stand-in in test-support/videosdk.tsx), and the clinic-visit
 * actions that now reach the server: marking a patient arrived and completing without a
 * prescription.
 */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { videosdk, resetVideoSdk, updateVideoSdk, Constants } from '../test-support/videosdk';
import { CallRoom, callStatus, useLiveCall } from '../src/call/CallRoom';
import { joinableMedia, type MediaCredentials } from '../src/call/media';

const mockPost = jest.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({}));
jest.mock('../src/services/live/http', () => ({ api: { post: (path: string, body?: unknown) => mockPost(path, body), get: jest.fn() } }));

const media: MediaCredentials = {
  provider: 'videosdk',
  url: 'https://api.videosdk.live',
  roomId: 'abcd-efgh-ijkl',
  token: 'doctor-token',
  expiresAt: '2026-11-23T12:00:00Z',
  participantId: 'doctor-1',
  mode: 'video',
};

let controls: ReturnType<typeof useLiveCall> = null;
function Probe() {
  controls = useLiveCall();
  return <Text>{controls ? (callStatus(controls, 'Arjun Sharma') ?? 'on call') : 'no call'}</Text>;
}

async function mount(creds: MediaCredentials = media, mode: 'video' | 'audio' = 'video') {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <CallRoom media={creds} mode={mode} code="KDC-AP-9" name="Dr. Kavya Rao">
        <Probe />
      </CallRoom>,
    );
  });
  return tree;
}
const text = (tree: ReactTestRenderer.ReactTestRenderer) => tree.root.findAllByType(Text).map((t) => t.props.children).join(' ');
const fire = (name: string, ...args: unknown[]) => act(async () => videosdk.fire(name, ...args));

beforeEach(() => {
  resetVideoSdk();
  mockPost.mockClear();
  controls = null;
});

describe('the doctor’s call room', () => {
  it('joins the VideoSDK room with the server’s credentials and gives the screens live controls', async () => {
    const tree = await mount();
    expect(videosdk.providerProps).toMatchObject({
      token: 'doctor-token',
      joinWithoutUserInteraction: true,
      config: { roomId: 'abcd-efgh-ijkl', participantId: 'doctor-1', participantName: 'Dr. Kavya Rao', micEnabled: true, camEnabled: true },
    });
    expect(text(tree)).toContain('Connecting…');
    await fire('onRoomJoined');
    expect(text(tree)).toContain('Waiting for Arjun Sharma to join');
    // A video call starts on the loudspeaker.
    expect(videosdk.changeMic).toHaveBeenLastCalledWith('SPEAKER_PHONE');

    // The patient joins with their camera on.
    await act(async () => updateVideoSdk(() => void videosdk.remote.set('patient-4', true)));
    await fire('onParticipantJoined', { id: 'patient-4' });
    expect(text(tree)).toContain('on call');
    expect(controls?.remoteCamera).toMatchObject({ participantId: 'patient-4' });
    expect(controls?.ownCamera).toMatchObject({ participantId: 'doctor-1' });

    await act(async () => controls!.toggleMic());
    expect(videosdk.toggleMic).toHaveBeenCalled();
    await act(async () => controls!.toggleCamera());
    expect(videosdk.toggleCam).toHaveBeenCalled();
    await act(async () => controls!.switchCamera());
    expect(videosdk.changeCam).toHaveBeenCalledWith();
    await act(async () => controls!.toggleSpeaker());
    expect(videosdk.changeMic).toHaveBeenLastCalledWith('EARPIECE');

    // The patient's camera goes off, then they leave.
    await act(async () => updateVideoSdk(() => void videosdk.remote.set('patient-4', false)));
    expect(controls?.remoteCamera).toBeNull();
    await act(async () => updateVideoSdk(() => void videosdk.remote.delete('patient-4')));
    await fire('onParticipantLeft', { id: 'patient-4' }, { code: 0, message: '' });
    expect(text(tree)).toContain('Arjun Sharma left the call');

    // Leaving leaves once, even when the screen then closes.
    await act(async () => controls!.leave());
    await act(async () => tree.unmount());
    expect(videosdk.leave).toHaveBeenCalledTimes(1);
  });

  it('leaves the room when the call screen closes', async () => {
    const tree = await mount();
    await fire('onRoomJoined');
    await act(async () => tree.unmount());
    expect(videosdk.leave).toHaveBeenCalledTimes(1);
  });

  it('keeps the camera off for an audio call and holds it to the ear', async () => {
    await mount({ ...media, mode: 'audio' }, 'audio');
    expect(videosdk.providerProps).toMatchObject({ config: { camEnabled: false, micEnabled: true } });
    await fire('onRoomJoined');
    expect(videosdk.changeMic).toHaveBeenLastCalledWith('EARPIECE');
    // No camera in an audio consultation: VideoSDK tokens can't stop it, so the app doesn't offer it.
    expect(controls?.videoAllowed).toBe(false);
    expect(controls?.cameraOn).toBe(false);
    expect(controls?.ownCamera).toBeNull();
    await act(async () => controls!.toggleCamera());
    await act(async () => controls!.switchCamera());
    expect(videosdk.toggleCam).not.toHaveBeenCalled();
    expect(videosdk.changeCam).not.toHaveBeenCalled();
  });

  it('follows the server’s mode: an audio call on the video screen joins with the camera off', async () => {
    await mount({ ...media, mode: 'audio' }, 'video');
    expect(videosdk.providerProps).toMatchObject({ config: { camEnabled: false } });
    expect(controls?.videoAllowed).toBe(false);
  });

  it('reports drops and reconnections, but not leaving on purpose', async () => {
    const tree = await mount();
    await fire('onRoomJoined');
    await fire('onRoomStateChanged', { roomState: 'RECONNECTING' });
    expect(text(tree)).toContain('Reconnecting…');
    await fire('onRoomStateChanged', { roomState: 'CONNECTED' });
    expect(mockPost).toHaveBeenLastCalledWith('doctor/consultations/KDC-AP-9/connection', { event: 'reconnected' });
    await fire('onQualityLimitation', { type: 'bandwidth', state: 'detected', timestamp: 1 });
    expect(controls?.weak).toBe(true);

    await fire('onRoomLeft', { code: Constants.leaveReason.WEBSOCKET_CONNECTION_ATTEMPTS_EXHAUSTED, message: 'lost' });
    expect(mockPost).toHaveBeenLastCalledWith('doctor/consultations/KDC-AP-9/connection', { event: 'dropped' });
    expect(controls?.link).toBe('lost');

    mockPost.mockClear();
    await fire('onRoomLeft', { code: Constants.leaveReason.MANUAL_LEAVE_CALLED, message: '' });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('joins only VideoSDK credentials', () => {
    expect(joinableMedia(media)).toBe(media);
    expect(joinableMedia({ ...media, provider: 'livekit' })).toBeNull();
    expect(joinableMedia({ ...media, provider: 'none' })).toBeNull();
    expect(joinableMedia(null)).toBeNull();
  });
});

describe('clinic visits and completion on the server', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const flows = require('../src/services/live/flows-schedule') as typeof import('../src/services/live/flows-schedule');
  const { useAppointments } = require('../src/store/appointments') as typeof import('../src/store/appointments');
  const { useCallMedia } = require('../src/call/media') as typeof import('../src/call/media');
  const apptId = () => useAppointments.getState().appointments[0].id;

  it('keeps VideoSDK credentials from the start call, and says plainly when another provider can’t be joined', async () => {
    const id = apptId();
    mockPost.mockResolvedValueOnce({ media });
    flows.beginConsultation(id);
    await act(async () => undefined);
    expect(useCallMedia.getState().byAppt[id]).toEqual({ media, notice: null });

    mockPost.mockResolvedValueOnce({ media: { ...media, provider: 'livekit' } });
    flows.beginConsultation(id);
    await act(async () => undefined);
    expect(useCallMedia.getState().byAppt[id].media).toBeNull();
    expect(useCallMedia.getState().byAppt[id].notice).toMatch(/aren’t available/);

    mockPost.mockResolvedValueOnce({ media: null, mediaUnavailableReason: 'Video calls aren’t set up yet.' });
    flows.beginConsultation(id);
    await act(async () => undefined);
    expect(useCallMedia.getState().byAppt[id]).toEqual({ media: null, notice: 'Video calls aren’t set up yet.' });
  });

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

describe('call-quality samples', () => {
  const { qualitySample } = require('../src/call/CallRoom') as typeof import('../src/call/CallRoom');
  it('reports loss since the last sample and the worst round trip', () => {
    const first = qualitySample(null, [{ totalPackets: 990, packetsLost: 10, rtt: 80 }, { totalPackets: 0, packetsLost: 0, rtt: 120 }]);
    expect(first.sample).toEqual({ packetLossPct: 1, latencyMs: 120 });
    const next = qualitySample(first.count, [{ totalPackets: 1990, packetsLost: 10, rtt: 60 }]);
    expect(next.sample).toEqual({ packetLossPct: 0, latencyMs: 60 });
  });
  it('sends nothing before there is anything to measure', () => {
    expect(qualitySample(null, []).sample).toBeNull();
  });
});
