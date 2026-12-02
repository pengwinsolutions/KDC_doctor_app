import React from 'react';
import { CalendarX2, UserX } from 'lucide-react-native';
import { Div } from '../primitives/index';
import { Screen } from '../ui/Screen';
import { ScreenHeader } from '../ui/Nav';
import { Button } from '../ui/Button';
import { LoadingState, StateBlock } from '../ui/Feedback';
import { useNav } from '../../navigation/navigation';
import { LIVE } from '../../services/config';
import { ServiceError } from '../../services';
import { loadAppointment } from '../../services/live/sync-schedule';
import { useAppointments } from '../../store/appointments';
import { useRecords } from '../../store/records';
import { useSelection } from '../../store/selection';

type Gate = 'loading' | 'ready' | 'missing';

/** What the doctor sees instead of a screen whose appointment or patient can't be shown. */
function Missing({ kind }: { kind: 'appointment' | 'patient' }) {
  const nav = useNav();
  return (
    <Screen background="bg-canvas">
      <ScreenHeader title={kind === 'appointment' ? 'Appointment' : 'Patient'} onBack={nav.back} />
      <Div className="flex-1 flex-col justify-center pb-[120px]">
        <StateBlock
          tone="neutral"
          icon={kind === 'appointment' ? <CalendarX2 className="h-[31px] w-[31px]" strokeWidth={1.8} /> : <UserX className="h-[31px] w-[31px]" strokeWidth={1.8} />}
          title={kind === 'appointment' ? 'Appointment not found' : 'Patient not found'}
          body={kind === 'appointment' ? 'It may have been cancelled or moved to another doctor. Open it again from your appointments.' : 'This record isn’t available. Open the patient again from your patient list.'}
          primary={<Button onClick={() => nav.resetTo(kind === 'appointment' ? 'dr-appointments' : 'dr-patients')}>{kind === 'appointment' ? 'Go to appointments' : 'Go to patients'}</Button>}
        />
      </Div>
    </Screen>
  );
}

function Loading() {
  return (
    <Screen background="bg-canvas">
      <Div className="flex-1 flex-col justify-center pb-[120px]">
        <LoadingState label="Loading appointment" />
      </Div>
    </Screen>
  );
}

/**
 * Live: the screen opens only for the appointment that was selected, loaded from the server with
 * the patient's allergies, conditions and current medicines (the schedule list has none of these,
 * and the allergy banner and prescribing check read them). An appointment that isn't loaded yet
 * (an old one opened from a notice) is fetched first; one that can't be found says so, instead of
 * falling back to another patient's appointment.
 */
export function useAppointmentGate(): Gate {
  const selected = useSelection((s) => s.apptId);
  const known = useAppointments((s) => (selected ? s.appointments.some((a) => a.id === selected) : false));
  const [failed, setFailed] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!LIVE || !selected) return;
    let alive = true;
    setFailed(null);
    loadAppointment(selected)
      .then((appt) => {
        // Opened before it was loaded (from a notice): its patient is selected now too, for the patient links.
        const sel = useSelection.getState();
        if (alive && sel.apptId === appt.id && !sel.patientId && appt.patientId) sel.select({ patientId: appt.patientId });
      })
      .catch((e: unknown) => {
      // Not the doctor's (any more) or gone: never show what was cached for it.
      if (alive && e instanceof ServiceError && (e.code === 'not_found' || e.code === 'forbidden')) setFailed(selected);
      else if (alive) setFailed((f) => f ?? (known ? null : selected));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  if (!LIVE) return 'ready';
  if (!selected || failed === selected) return 'missing';
  return known ? 'ready' : 'loading';
}

/** Live: a patient screen needs a patient that was selected and is in the records. */
export function usePatientGate(): Gate {
  const selected = useSelection((s) => s.patientId);
  const known = useRecords((s) => (selected ? s.patients.some((p) => p.id === selected) : false));
  if (!LIVE) return 'ready';
  return selected && known ? 'ready' : 'missing';
}

export function withAppointment<P extends object>(Component: React.ComponentType<P>) {
  return function AppointmentScreen(props: P) {
    const gate = useAppointmentGate();
    if (gate === 'missing') return <Missing kind="appointment" />;
    if (gate === 'loading') return <Loading />;
    return <Component {...props} />;
  };
}

export function withPatient<P extends object>(Component: React.ComponentType<P>) {
  return function PatientScreen(props: P) {
    return usePatientGate() === 'missing' ? <Missing kind="patient" /> : <Component {...props} />;
  };
}
