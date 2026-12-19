import { Btn, Div, Img, P, Span, TextField } from '../components/primitives/index'
import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { mobileInput, mobileProblem } from '../utils/mobileInput'
import {
  ShieldCheck,
  ChevronRight,
  Lock,
  Eye,
  Camera,
  Check,
  Upload,
  FileCheck2,
  Clock,
  CircleAlert,
  Stethoscope,
  Languages,
  Building2,
  Award,
  Pencil,
  X,
  BadgeCheck,
  ChevronLeft,
  FileText,
  UserRound,
} from '../components/primitives/icons'
import { Screen, DEVICE, solidBarInset } from '../components/ui/Screen'
import { Logo, EcgLine } from '../components/ui/Logo'
import { StepBar } from '../components/ui/Display'
import { Button, IconButton, StickyBar } from '../components/ui/Button'
import { Field, OtpInput } from '../components/ui/Inputs'
import { FieldError, FormInput, FormSelect, FormTextArea, useZodForm } from '../components/ui/Form'
import { Card, Divider, SectionHeader, StatusBadge, KeyValue, ProgressBar } from '../components/ui/Display'
import { ScreenHeader } from '../components/ui/Nav'
import { Banner, ModalSheet } from '../components/ui/Feedback'
import { DOCTOR_SCENE } from '../mock-data/media'
import { experienceHistory, rupee } from '../mock-data/mock'
import { COUNCILS, EXPERIENCE_OPTIONS, LANGUAGES, SPECIALIZATIONS, subSpecializationsFor, experienceLabel } from '../mock-data/options'
import { DoctorAvatar, VerifiedDoctorBadge, MODE } from '../components/doctor/index'
import { missingItemRow, takePendingRegistrationStep } from '../components/doctor/RegistrationChecklist'
import { isDevLaunch, useNav } from '../navigation/navigation'
import { Linking, StatusBar } from 'react-native'
import { useHardwareBack } from '../hooks/useHardwareBack'
import { useController } from 'react-hook-form'
import { useSession } from '../store/session'
import { LIVE } from '../services/config'
import { request, restoreSession } from '../services/live/http'
import { loadVerification } from '../services/live/sync-account'
import { useDoctor } from '../store/doctor'
import { useVerification } from '../store/verification'
import { pickDocument } from '../platform/imagePicker'
import { savePhotoLive } from '../services/live/profile'
import { showToast } from '../store/toast'
import { openLegal } from '../domain/legal'
import { ServiceError } from '../services'
import { declaredSchema, GENDER_OPTIONS, loginSchema, newPasswordSchema, otpSchema, profileSetupSchema, profileSetupLiveSchema, registerSchema, type DeclaredForm } from '../validation/schemas'
import type { PickedFile, VerificationDocument, VerificationStatus } from '../types'

/* ===================================================== 01 — Splash ======== */

function nextAfterSplash() {
  return useSession.getState().token ? 'dr-st-loading' : 'dr-login'
}

/** Live: a session continues if the Keychain's refresh token still works (or the server can't say). */
async function nextAfterSplashLive() {
  const state = await restoreSession()
  return state === 'signed-out' ? 'dr-login' : 'dr-st-loading'
}

export function SplashScreen() {
  const nav = useNav()
  React.useEffect(() => {
    if (isDevLaunch()) return
    if (LIVE) {
      let alive = true
      const started = Date.now()
      nextAfterSplashLive().then((next) => {
        setTimeout(() => alive && nav.resetTo(next), Math.max(0, 1600 - (Date.now() - started)))
      })
      return () => {
        alive = false
      }
    }
    const t = setTimeout(() => nav.resetTo(nextAfterSplash()), 1600)
    return () => clearTimeout(t)
  }, [nav])
  return (
    <Screen background="bg-white" padTop={false} padBottom={false}>
      <Btn
        onPress={() => nav.resetTo(nextAfterSplash())}
        className="relative  h-full w-full flex-col items-center justify-center bg-clinical"
      >
        <Div className="relative  flex-col items-center">
          <Logo variant="wordmark" width={206} className="animate-riseIn" />
          <Div className="mt-2 h-[24px]">
            <EcgLine animate width={250} height={24} stroke="#0068C8" />
          </Div>
          <P className="mt-1 text-[16px] font-semibold tracking-[-0.2px] text-vital-600">Your health in your hands</P>

          {/* The one mark that separates this build from the patient app */}
          <Span className="mt-6 inline-flex flex-row items-center gap-2 rounded-chip bg-ink-900 px-3.5 py-[7px]">
            <Stethoscope className="h-[13px] w-[13px] text-white" strokeWidth={2.3} />
            <Span className="text-[11.5px] font-bold uppercase tracking-[.14em] text-white">For Doctors</Span>
          </Span>
        </Div>

        <Div className="absolute inset-x-0  flex-col items-center" style={{ bottom: DEVICE.safeBottom + 28 }}>
          <P className="text-micro font-medium uppercase tracking-[.12em] text-ink-300">KDC Healthcare · India</P>
        </Div>
      </Btn>
    </Screen>
  )
}

/* ==================================================== 02 — Welcome ======== */

export function WelcomeScreen() {
  const nav = useNav()
  return (
    <Screen background="bg-white" padTop={false} padBottom={false}>
      <Div className="relative h-full w-full">
        <Div className="absolute inset-x-0 top-0 h-[430px] overflow-hidden">
          <Img src={DOCTOR_SCENE.welcome} alt="" className="h-full w-full object-cover" />
          <Div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(180deg, rgba(8,20,34,.46) 0%, rgba(8,20,34,.06) 42%, #fff 100%)' }}
          />
        </Div>

        <Div className="absolute inset-x-0 px-6" style={{ top: DEVICE.safeTop + 6 }}>
          <Logo variant="wordmark" width={78} className="drop-shadow-[0_1px_10px_rgba(255,255,255,.75)]" />
        </Div>

        <Div
          className="absolute inset-x-0 bottom-0  flex-col px-6"
          style={{ top: 382, paddingBottom: DEVICE.safeBottom + 16 }}
        >
          <P className="text-micro font-bold uppercase tracking-[.14em] text-brand-600">KDC+ for Doctors</P>
          <P className="mt-2.5 font-display text-[30px] font-extrabold leading-[35px] tracking-[-0.7px] text-ink-900">
            Care that starts with you.
          </P>
          <P className="mt-3 text-body-lg leading-[23px] text-ink-500">
            Connect with patients and provide trusted healthcare through KDC+.
          </P>

          <Div className="mt-6  grid-cols-3 gap-2.5">
            {[
              { v: '11.4k', l: 'Consultations' },
              { v: '4.9', l: 'Patient rating' },
              { v: '< 2 min', l: 'Avg. wait' },
            ].map((s) => (
              <Div key={s.l} className="rounded-tile bg-ink-50 px-3 py-3">
                <P className="font-display text-[18px] font-extrabold leading-none tabular-nums text-ink-900">{s.v}</P>
                <P className="mt-1.5 text-[10.5px] leading-[13px] text-ink-500">{s.l}</P>
              </Div>
            ))}
          </Div>

          <Div className="mt-auto pt-7">
            <Button onClick={() => nav.navigate('dr-login')}>Continue</Button>
            <P className="mt-3.5 text-center text-caption leading-[17px] text-ink-400">
              Only registered medical practitioners may create an account.
            </P>
          </Div>
        </Div>
      </Div>
    </Screen>
  )
}

/* ====================================================== 03 — Login ======== */

const DEMO_PASSWORD = 'Kdc@doctor'

export function LoginScreen() {
  const nav = useNav()
  const requestOtp = useSession((st) => st.requestOtp)
  const requestRecovery = useSession((st) => st.requestRecovery)
  // The demo signs in with a prefilled account; live builds start empty.
  const form = useZodForm(loginSchema, LIVE ? { mobile: '', password: '' } : { mobile: '98490 11204', password: DEMO_PASSWORD })
  const { field: mobile, fieldState: mobileState } = useController({ control: form.control, name: 'mobile' })
  const [showPassword, setShowPassword] = React.useState(false)
  const [recovering, setRecovering] = React.useState(false)

  const applyError = (e: unknown) => {
    if (e instanceof ServiceError && (e.field === 'mobile' || e.field === 'password')) {
      form.setError(e.field, { message: e.message })
    } else {
      form.setError('password', { message: e instanceof Error ? e.message : 'Something went wrong. Try again.' })
    }
  }

  const submit = form.handleSubmit(async (v) => {
    try {
      if (!(await requestOtp(v.mobile, v.password))) return nav.navigate('dr-otp')
      // Live: the loading screen fetches the profile, then routes by verification status.
      nav.resetTo(LIVE || useVerification.getState().status === 'approved' ? 'dr-st-loading' : 'dr-verification')
    } catch (e) {
      applyError(e)
    }
  })

  const forgot = async () => {
    if (!(await form.trigger('mobile'))) return
    setRecovering(true)
    try {
      await requestRecovery(form.getValues('mobile'))
      nav.navigate('dr-otp')
    } catch (e) {
      applyError(e)
    } finally {
      setRecovering(false)
    }
  }

  return (
    <Screen background="bg-white" padBottom={false}>
      <Div className=" flex-1 flex-col px-6">
        <Div className="flex-row items-center justify-between pt-5">
          <Div className="flex-row items-center gap-2.5">
            <Logo variant="wordmark" width={74} />
            <Span className="rounded-[7px] bg-ink-900 px-2 py-[4px] text-[9.5px] font-bold uppercase tracking-[.12em] text-white">
              For Doctors
            </Span>
          </Div>
          <Btn
            onPress={() => nav.navigate('dr-support')}
            className="tap text-body-sm font-semibold text-brand-600"
          >
            Need help?
          </Btn>
        </Div>

        <StepBar step={1} total={4} className="mt-7" />

        <P className="mt-5 font-display text-[30px] font-extrabold leading-[35px] tracking-[-0.7px] text-ink-900">
          Welcome, Doctor
        </P>
        <P className="mt-2.5 text-body-lg leading-[23px] text-ink-500">
          Sign in with the mobile number registered against your medical council record.
        </P>

        <Div className="mt-7 gap-4">
          <Div>
            <P className="block text-body-sm font-semibold text-ink-600">Registered mobile number</P>
            <Div className={`mt-2 flex-row h-[56px] items-center rounded-ctl bg-white px-4 ring-[1.5px] ring-inset ${mobileState.error ? 'ring-critical-500' : 'ring-brand-600'}`}>
              <Span className="mr-3 shrink-0 border-r border-ink-200 pr-3 font-display text-[16px] font-bold text-ink-900">
                +91
              </Span>
              <TextField
                inputMode="numeric"
                keyboardType="number-pad"
                placeholder="10-digit mobile number"
                value={mobile.value}
                // Digits only, 10 at most; a pasted +91 or leading 0 is dropped.
                onChangeText={(t: string) => mobile.onChange(mobileInput(t))}
                maxLength={10}
                onBlur={mobile.onBlur}
                className="h-full min-w-0 flex-1 bg-transparent font-display text-[18px] font-bold tracking-[0.4px] text-ink-900 "
              />
              <MobileProgress value={mobile.value} />
            </Div>
            <FieldError message={mobileState.error?.message} />
          </Div>

          <FormInput
            control={form.control}
            name="password"
            label="Password"
            type={showPassword ? 'text' : 'password'}
            suffix={
              <Btn onPress={() => setShowPassword((v) => !v)} className="tap text-ink-400">
                <Eye className="h-[17px] w-[17px]" strokeWidth={2.1} />
              </Btn>
            }
          />

          <Div className="flex-row justify-end">
            <Btn
              onPress={forgot}
              disabled={recovering}
              className="tap text-body-sm font-semibold text-brand-600"
            >
              Forgot password?
            </Btn>
          </Div>

          <Button onClick={submit} loading={form.formState.isSubmitting}>
            Continue
          </Button>
        </Div>

        {/* There is no self-serve sign-up — say so, and say what it takes */}
        <Div className="mt-auto pb-4 pt-8" style={{ paddingBottom: 16 + solidBarInset() }}>
        <Div className="flex-row items-center gap-3">
          <Span className="h-[1px] flex-1 bg-ink-100" />
          <Span className="text-caption font-semibold uppercase tracking-[.1em] text-ink-400">New to KDC+?</Span>
          <Span className="h-[1px] flex-1 bg-ink-100" />
        </Div>
        <Btn
          onPress={() => nav.navigate('dr-register')}
          className="tap mt-4 mb-6 flex-row items-center gap-3.5 rounded-tile bg-ink-900 p-4 shadow-card"
          accessibilityLabel="Create a doctor account"
        >
          <Span className="flex-col h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] bg-white/10">
            <Stethoscope className="h-[19px] w-[19px] text-white" strokeWidth={2.2} />
          </Span>
          <Div className="min-w-0 flex-1">
            <P className="text-body-lg font-bold text-white">Create an account</P>
            <P className="mt-0.5 text-caption leading-[17px] text-white/60">Register as a doctor · about 10 minutes with your council registration and certificates</P>
          </Div>
          <ChevronRight className="h-[18px] w-[18px] shrink-0 text-white/60" strokeWidth={2.4} />
        </Btn>
          <Div className="flex-row items-center justify-center gap-5">
            {[
              { Icon: ShieldCheck, label: 'Council verified' },
              { Icon: Lock, label: 'Encrypted' },
              { Icon: FileCheck2, label: 'Audit logged' },
            ].map((a) => (
              <Span key={a.label} className="flex-row items-center gap-1.5 text-caption font-medium text-ink-500">
                <a.Icon className="h-[13px] w-[13px] text-vital-600" strokeWidth={2.3} />
                {a.label}
              </Span>
            ))}
          </Div>
          <P className="mt-4 px-2 text-center text-caption leading-[17px] text-ink-400">
            Access to patient records is logged against your registration. By continuing you agree to the KDC+ Practitioner Agreement,{' '}
            <Span className="font-semibold text-ink-600 underline" accessibilityRole="link" onPress={() => openLegal('terms')}>Terms & Conditions</Span> and{' '}
            <Span className="font-semibold text-ink-600 underline" accessibilityRole="link" onPress={() => openLegal('privacy')}>Privacy Policy</Span>.
          </P>
        </Div>
      </Div>
    </Screen>
  )
}

/** Inside a mobile field: "7/10" while typing, a tick once it is a valid number. */
function MobileProgress({ value }: { value: string }) {
  const n = mobileInput(value ?? '').length
  if (!n) return null
  if (!mobileProblem(value)) {
    return (
      <Span className="flex-col h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-vital-600">
        <Check className="h-[12px] w-[12px] text-white" strokeWidth={3.4} />
      </Span>
    )
  }
  return <Span className="shrink-0 text-caption font-semibold tabular-nums text-ink-400">{n}/10</Span>
}

/* =================================================== 03b — Register ====== */

/** A doctor applying to join: account first (mobile verified by SMS), then the step-by-step application. */
export function RegisterScreen() {
  const nav = useNav()
  const requestRegistration = useSession((st) => st.requestRegistration)
  const form = useZodForm(registerSchema, { name: '', gender: '', mobile: '', email: '', password: '', confirm: '', agree: false })
  const { field: mobile, fieldState: mobileState } = useController({ control: form.control, name: 'mobile' })
  const { field: agree, fieldState: agreeState } = useController({ control: form.control, name: 'agree' })
  const [showPassword, setShowPassword] = React.useState(false)

  const submit = form.handleSubmit(async (v) => {
    try {
      await requestRegistration({ name: v.name.trim(), gender: v.gender, mobile: v.mobile, email: v.email || undefined, password: v.password })
      nav.navigate('dr-otp')
    } catch (e) {
      const field = e instanceof ServiceError && e.field && ['name', 'mobile', 'email', 'password'].includes(e.field) ? (e.field as 'name') : 'mobile'
      form.setError(field, { message: e instanceof Error ? e.message : 'Something went wrong. Try again.' })
    }
  })

  return (
    <Screen background="bg-canvas" padTop={false} padBottom={false} statusBackdrop="bg-ink-900">
      <StatusBar barStyle="light-content" />
      <Div className="bg-ink-900 px-5 pb-7" style={{ paddingTop: DEVICE.safeTop + 8 }}>
        <Div className="flex-row items-center justify-between">
          <IconButton size={38} tone="glass" label="Back" onClick={() => nav.back()}>
            <ChevronLeft className="h-[20px] w-[20px] text-white" strokeWidth={2.4} />
          </IconButton>
          <Span className="rounded-chip bg-white/10 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[.12em] text-white/80">KDC+ for doctors</Span>
        </Div>
        <P className="mt-5 font-display text-[28px] font-extrabold leading-[33px] text-white">Join KDC+ as a doctor</P>
        <P className="mt-1.5 text-body-sm leading-[19px] text-white/65">
          Create your account, verify your mobile, then complete your registration. Patients can book you once our medical team verifies your documents.
        </P>
        <Div className="mt-5 flex-row flex-wrap gap-2">
          {['1  Account', '2  Details', '3  Documents', '4  Review'].map((t, i) => (
            <Span key={t} className={`rounded-chip px-3 py-1.5 text-[11.5px] font-bold ${i === 0 ? 'bg-brand-600 text-white' : 'bg-white/10 text-white/60'}`}>
              {t}
            </Span>
          ))}
        </Div>
      </Div>

      <Div className="flex-1 gap-4 px-5 pb-[150px] pt-5">
        <Card elevation="tile">
          <Div className="mb-3 flex-row items-center gap-2">
            <UserRound className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
            <P className="text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Your account</P>
          </Div>
          <Div className="gap-3.5">
            <FormInput control={form.control} name="name" label="Full name" required hint="With the title, as on your council registration" placeholder="Dr. Ananya Rao" />
            <FormSelect control={form.control} name="gender" label="Gender" required options={[...GENDER_OPTIONS]} />
            <Div>
              <P className="block text-body-sm font-semibold text-ink-600">
                Mobile number <Span className="text-critical-600">*</Span>
              </P>
              <Div className={`mt-2 flex-row h-[52px] items-center rounded-ctl bg-white px-4 ring-inset ${mobileState.error ? 'ring-[1.5px] ring-critical-500' : 'ring-1 ring-ink-200'}`}>
                <Span className="mr-3 shrink-0 border-r border-ink-200 pr-3 font-display text-[16px] font-bold text-ink-900">+91</Span>
                <TextField
                  inputMode="numeric"
                  keyboardType="number-pad"
                  value={mobile.value}
                  onChangeText={(t: string) => mobile.onChange(mobileInput(t))}
                maxLength={10}
                  onBlur={mobile.onBlur}
                  placeholder="10-digit mobile number"
                  className="h-full min-w-0 flex-1 bg-transparent font-display text-[17px] font-bold tracking-[0.4px] text-ink-900 "
                />
                <MobileProgress value={mobile.value} />
              </Div>
              <FieldError message={mobileState.error?.message} />
              <P className="mt-1 text-caption text-ink-400">We send a code to verify it. Use the number on your council record.</P>
            </Div>
            <FormInput control={form.control} name="email" label="Email (optional)" placeholder="you@example.com" inputMode="email" autoCapitalize="none" />
          </Div>
        </Card>

        <Card elevation="tile">
          <Div className="mb-3 flex-row items-center gap-2">
            <Lock className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
            <P className="text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Password</P>
          </Div>
          <Div className="gap-3.5">
            <FormInput
              control={form.control}
              name="password"
              label="Create a password"
              required
              hint="At least 8 characters. Not your mobile number."
              type={showPassword ? 'text' : 'password'}
              suffix={
                <Btn onPress={() => setShowPassword((v) => !v)} className="tap text-ink-400" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}>
                  <Eye className="h-[17px] w-[17px]" strokeWidth={2.1} />
                </Btn>
              }
            />
            <FormInput control={form.control} name="confirm" label="Confirm password" required type={showPassword ? 'text' : 'password'} />
          </Div>
        </Card>

        <Btn onPress={() => agree.onChange(!agree.value)} className="tap flex-row items-start gap-3 rounded-tile bg-white p-4 shadow-tile" accessibilityLabel="Accept the Practitioner Agreement">
          <Span className={`mt-[1px] flex-col h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] ${agree.value ? 'bg-brand-600' : 'border-[1.5px] border-ink-300 bg-white'}`}>
            {agree.value && <Check className="h-[14px] w-[14px] text-white" strokeWidth={3} />}
          </Span>
          <Div className="min-w-0 flex-1">
            <P className="text-body-sm leading-[19px] text-ink-700">
              I am a registered medical practitioner and accept the KDC+ <Span className="font-semibold text-ink-900">Practitioner Agreement</Span>. Access to patient records is logged against my registration.
            </P>
            <FieldError message={agreeState.error?.message} />
          </Div>
        </Btn>

        <Btn onPress={() => nav.back()} className="tap self-center py-2">
          <Span className="text-body-sm text-ink-500">
            Already registered? <Span className="font-bold text-brand-600">Sign in</Span>
          </Span>
        </Btn>
      </Div>

      <StickyBar>
        <Button onClick={submit} loading={form.formState.isSubmitting}>
          Create account & verify mobile
        </Button>
      </StickyBar>
    </Screen>
  )
}

/* ======================================================== 04 — OTP ======== */

function maskedMobile(mobile: string) {
  return `+91 ${mobile.slice(0, 5)} •••• ${mobile.slice(-2)}`
}

const RESEND_SECONDS = 19

export function OtpScreen() {
  const nav = useNav()
  const otpMobile = useSession((st) => st.otpMobile)
  const verifyOtp = useSession((st) => st.verifyOtp)
  const resendOtp = useSession((st) => st.resendOtp)
  const resetPassword = useSession((st) => st.resetPassword)
  const otpMode = useSession((st) => st.otpMode)
  // Live recovery (and an invited doctor's first password): the code sets a new password.
  const settingPassword = LIVE && otpMode === 'recovery'
  const passwordForm = useZodForm(newPasswordSchema, { newPassword: '' })
  const profile = useDoctor((st) => st.profile)
  const form = useZodForm(otpSchema, { code: LIVE ? '' : '729415' })
  const { field: code, fieldState: codeState } = useController({ control: form.control, name: 'code' })
  const [remaining, setRemaining] = React.useState(RESEND_SECONDS)

  React.useEffect(() => {
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000)
    return () => clearInterval(t)
  }, [])

  const resend = async () => {
    try {
      await resendOtp()
      setRemaining(RESEND_SECONDS)
      showToast('Code resent', 'info')
    } catch (e) {
      // e.g. the server's "Please wait 23 seconds before requesting another code."
      showToast('Couldn’t resend the code', 'critical', e instanceof Error ? e.message : undefined)
    }
  }

  const submit = form.handleSubmit(async (v) => {
    if (settingPassword) {
      const ok = await passwordForm.trigger()
      if (!ok) return
      try {
        await resetPassword(v.code, passwordForm.getValues('newPassword'))
        showToast('Password saved. Sign in with your new password.', 'success')
        nav.resetTo('dr-login')
      } catch (e) {
        if (e instanceof ServiceError && e.field === 'newPassword') passwordForm.setError('newPassword', { message: e.message })
        else form.setError('code', { message: e instanceof Error ? e.message : 'Something went wrong. Try again.' })
      }
      return
    }
    try {
      await verifyOtp(v.code)
      // Live: the loading screen fetches the profile, then routes by verification status.
      nav.resetTo(LIVE || useVerification.getState().status === 'approved' ? 'dr-st-loading' : 'dr-verification')
    } catch (e) {
      form.setError('code', { message: e instanceof Error ? e.message : 'Something went wrong. Try again.' })
    }
  })

  return (
    <Screen background="bg-white">
      <Div className=" flex-1 flex-col px-6">
        <Btn
          onPress={nav.back}
          accessibilityLabel="Back"
          hitSlop={4}
          className="tap -ml-1 mt-2 flex-col h-[40px] w-[40px] items-center justify-center rounded-full bg-ink-50"
        >
          <ChevronRight className="h-[20px] w-[20px] rotate-180 text-ink-700" strokeWidth={2.4} />
        </Btn>

        <StepBar step={2} total={4} className="mt-6" />

        <P className="mt-5 font-display text-[29px] font-extrabold leading-[34px] tracking-[-0.7px] text-ink-900">
          Verification code
        </P>
        <P className="mt-2.5 text-body-lg leading-[23px] text-ink-500">
          Sent to <Span className="font-semibold text-ink-900">{otpMobile ? maskedMobile(otpMobile) : profile.mobileMasked}</Span>
        </P>
        <Btn onPress={nav.back} className="tap mt-2 self-start text-body-sm font-bold text-brand-600">
          Change number
        </Btn>

        <Div className="mt-8">
          <OtpInput
            value={code.value}
            error={Boolean(codeState.error)}
            onChange={(v) => {
              code.onChange(v)
              if (codeState.error) form.clearErrors('code')
            }}
          />
          <FieldError message={codeState.error?.message} />
        </Div>

        {settingPassword ? (
          <Div className="mt-5">
            <FormInput control={passwordForm.control} name="newPassword" label="New password" hint="At least 8 characters. Avoid your mobile number." type="password" />
          </Div>
        ) : null}

        <Div className="mt-5 flex-row items-center justify-between">
          <Span className="text-body-sm text-ink-400">
            Resend in <Span className="font-bold tabular-nums text-ink-800">{`00:${String(remaining).padStart(2, '0')}`}</Span>
          </Span>
          <Btn
            onPress={resend}
            className={`text-body-sm font-bold ${remaining > 0 ? 'text-ink-300' : 'text-brand-600'}`}
            disabled={remaining > 0}
          >
            Resend
          </Btn>
        </Div>

        <Div className="mt-7">
          <Button onClick={submit} loading={form.formState.isSubmitting}>
            {settingPassword ? 'Save password' : 'Verify & Continue'}
          </Button>
        </Div>

        <Div className="mt-6 flex-row items-start gap-2.5 rounded-tile bg-brand-50 p-3.5">
          <ShieldCheck className="mt-[1px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.2} />
          <P className="text-body-sm leading-[19px] text-brand-700">
            KDC+ will never ask for this code. Sharing it gives access to patient records held under your registration.
          </P>
        </Div>
      </Div>
    </Screen>
  )
}

/* =============================================== 05 — Verification ======== */

const DOC_STATE = {
  verified: { label: 'Verified', tone: 'success' as const },
  review: { label: 'In review', tone: 'caution' as const },
  missing: { label: 'Required', tone: 'critical' as const },
  rejected: { label: 'Rejected', tone: 'critical' as const },
}

const STATUS_CARD: Record<
  VerificationStatus,
  { title: string; iconWrap: string; Icon: React.ComponentType<any>; iconClass: string; bar: string }
> = {
  pending: {
    title: 'Verification pending',
    iconWrap: 'bg-caution-600/20 ring-1 ring-inset ring-caution-500/30',
    Icon: Clock,
    iconClass: 'text-caution-200',
    bar: 'bg-caution-500',
  },
  approved: {
    title: 'Verification complete',
    iconWrap: 'bg-vital-600/20 border  border-vital-500/30',
    Icon: Check,
    iconClass: 'text-vital-200',
    bar: 'bg-vital-500',
  },
  rejected: {
    title: 'Verification rejected',
    iconWrap: 'bg-critical-600/20 border  border-critical-500/30',
    Icon: CircleAlert,
    iconClass: 'text-critical-200',
    bar: 'bg-critical-500',
  },
}

/** Live: the reviewers sent the application back for more documents (server status docs_requested). */
const DOCS_REQUESTED_CARD = {
  title: 'Documents requested',
  iconWrap: 'bg-caution-600/20 ring-1 ring-inset ring-caution-500/30',
  Icon: Upload,
  iconClass: 'text-caution-200',
  bar: 'bg-caution-500',
}

const NEXT_STATUS: Record<VerificationStatus, VerificationStatus> = { pending: 'approved', approved: 'rejected', rejected: 'pending' }

export function VerificationScreen() {
  const nav = useNav()
  const status = useVerification((st) => st.status)
  const submitted = useVerification((st) => st.submitted)
  const expected = useVerification((st) => st.expected)
  const rejectionReason = useVerification((st) => st.rejectionReason)
  const declared = useVerification((st) => st.declared)
  const documents = useVerification((st) => st.documents)
  const setStatus = useVerification((st) => st.setStatus)
  const resubmit = useVerification((st) => st.resubmit)
  // Live: the server's stage, and whether the application can be sent now.
  const serverStatus = useVerification((st) => st.serverStatus)
  const canSubmit = useVerification((st) => st.canSubmit)
  const [resubmitting, setResubmitting] = React.useState(false)
  // Live: opened from a push (e.g. documents requested), the application may have moved on since the last load.
  React.useEffect(() => {
    if (LIVE) loadVerification().catch(() => undefined)
  }, [])

  /* While the application can still be changed (not submitted yet, sent back for documents, or
     rejected and open to a new application) it is filled in step by step, full screen: details,
     then documents, then a review before it is sent. Once sent, the screen shows where it stands. */
  const registering = LIVE ? canSubmit : status === 'rejected'
  /* Opened from Home's checklist: that step, and back to Home when it is done. */
  const [fromHome] = React.useState(() => takePendingRegistrationStep())
  const [step, setStep] = React.useState<1 | 2 | 3>(() => fromHome ?? (LIVE && serverStatus === 'docs_requested' ? 2 : 1))
  // After the details, the rest (documents, qualifications, clinic, fees) is finished from Home.
  const details = useDeclaredForm(() => (fromHome ? nav.back() : nav.resetTo('dr-home', 'home')))
  /* One step back inside the registration; from the first step, back where the doctor came from
     (Home when the registration opened straight after sign-in: it is finished from there). */
  const back = () => (step > 1 ? setStep((step - 1) as 1 | 2) : nav.back())
  // Android back does the same as the header arrow, only while this screen is the one showing.
  useHardwareBack(registering ? () => back() : null)
  React.useEffect(() => {
    if (LIVE && serverStatus === 'docs_requested') setStep((s) => (s === 1 ? 2 : s))
  }, [serverStatus])

  // Optional documents (live: "other", if the reviewer asks) never hold the application up.
  const requiredDocs = documents.filter((d) => d.required !== false)
  const done = requiredDocs.filter((d) => d.state === 'verified').length
  const missing = documents.filter((d) => (d.required !== false && d.state === 'missing') || d.state === 'rejected').length
  // Live: what the server says still stops submission, shown whenever there is something.
  const missingItems = useVerification((st) => st.missingItems)
  // Live: sent back for documents is its own state, not a rejection (the application is still open).
  const docsRequested = LIVE && serverStatus === 'docs_requested'
  const card = docsRequested ? DOCS_REQUESTED_CARD : STATUS_CARD[status]

  const [incomplete, setIncomplete] = React.useState<string[] | null>(null)
  /** Where each of the server's "not complete" items is filled in. */
  const fixFor = (item: string): { label: string; go: () => void } | null => {
    switch (missingItemRow(item)) {
      case 'documents':
        return { label: 'Upload documents', go: () => setStep(2) }
      case 'details':
        return { label: 'Edit details', go: () => setStep(1) }
      case 'qualifications':
        return { label: /^correct/i.test(item) ? 'Fix qualification' : 'Add qualification', go: () => nav.navigate('dr-professional-info') }
      case 'fees':
        return { label: 'Set fees', go: () => nav.navigate('dr-fees') }
      default:
        return null
    }
  }
  const submitForReview = async () => {
    if (missing > 0) {
      showToast(`${missing} document${missing > 1 ? 's' : ''} still required`, 'critical')
      setStep(2)
      return
    }
    setResubmitting(true)
    try {
      await resubmit()
      showToast(LIVE && serverStatus === 'draft' ? 'Submitted for review' : 'Resubmitted for review')
    } catch (e) {
      // Live: the server says what's still missing; each item links to where it's filled in.
      if (e instanceof ServiceError && e.field === 'application') setIncomplete(e.details)
      else showToast('Couldn’t submit', 'critical', e instanceof Error ? e.message : undefined)
    } finally {
      setResubmitting(false)
    }
  }

  const statusBody = () => {
    if (LIVE && serverStatus === 'draft') return 'Not submitted yet. Add your documents, check your details, then submit for review.'
    if (status === 'approved') return 'Your documents are verified. Consultations are now bookable by patients.'
    if (docsRequested) return `The review team asked: “${rejectionReason}” Upload what they asked for, then resubmit.`
    if (status === 'rejected') return LIVE && canSubmit ? `${rejectionReason} You can correct your details or documents and apply again.` : rejectionReason
    return `Submitted ${submitted}. Our medical review team usually responds ${expected}.`
  }

  const incompleteSheet = (
    /* Live: what the server says is still missing before review, each with where to fill it in. */
    <ModalSheet visible={incomplete !== null} title="Before you submit" subtitle="Your application needs:" onClose={() => setIncomplete(null)}>
      <Div className="gap-2.5 pb-2">
        {(incomplete ?? []).map((item) => {
          const fix = fixFor(item)
          return (
            <Div key={item} className="gap-2.5 rounded-tile bg-caution-50 p-3.5">
              <P className="text-body leading-[21px] text-ink-800">{item}</P>
              {fix && (
                <Button
                  size="sm"
                  block={false}
                  className="self-start px-4"
                  variant="secondary"
                  onClick={() => {
                    setIncomplete(null)
                    fix.go()
                  }}
                >
                  {fix.label}
                </Button>
              )}
            </Div>
          )
        })}
      </Div>
    </ModalSheet>
  )

  /* ------------------------------------------------- step by step, while it can change */
  if (registering) {
    return (
      <Screen background="bg-canvas" padTop={false} padBottom={false} statusBackdrop="bg-ink-900">
        {/* The registration's header is dark: light clock and icons while it shows. */}
        <StatusBar barStyle="light-content" />
        <RegistrationHero step={step} onBack={back} onStep={(n) => n < step && setStep(n)} />
        <Div className="flex-1 gap-4 px-5 pb-[150px] pt-5">
          {(docsRequested || (LIVE && serverStatus === 'rejected')) && (
            <Banner
              tone={docsRequested ? 'caution' : 'critical'}
              icon={<CircleAlert className="h-[16px] w-[16px]" strokeWidth={2.2} />}
              title={docsRequested ? 'The review team asked for documents' : 'Your last application was not approved'}
              body={rejectionReason || undefined}
            />
          )}
          {LIVE && missingItems.length > 0 && <MissingItemsCard items={missingItems} fixFor={fixFor} />}
          {step === 1 && <DeclaredDetailsFields form={details.form} />}
          {step === 2 && (
            <>
              <SectionIntro
                Icon={FileText}
                title="Upload your documents"
                body="Clear photos or scans of the originals. Our medical team checks each one against your council registration."
              />
              <DocumentsList allowReplace={LIVE && serverStatus !== 'draft'} />
            </>
          )}
          {step === 3 && (
            <>
              <SectionIntro
                Icon={BadgeCheck}
                title="Check and submit"
                body={`Once submitted, our medical review team usually responds ${expected || 'within 2 working days'}.`}
              />
              <Card elevation="tile">
                <Div className="mb-1 flex-row items-center justify-between">
                  <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Your details</P>
                  <Btn onPress={() => setStep(1)} className="tap text-body-sm font-bold text-brand-600">Edit</Btn>
                </Div>
                <KeyValue label="Name" value={declared.name || '—'} />
                <KeyValue label="Registration no." value={declared.regNo || '—'} />
                <KeyValue label="Council" value={declared.council || '—'} />
                <KeyValue label="Specializations" value={[declared.specialization, ...(declared.additionalSpecializations ?? [])].filter(Boolean).join(', ') || '—'} />
                <KeyValue label="Qualification" value={declared.qualification || '—'} />
                <KeyValue label="Experience" value={declared.experience ? experienceLabel(declared.experience) : '—'} />
              </Card>
              <Card elevation="tile">
                <Div className="mb-1 flex-row items-center justify-between">
                  <P className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Documents</P>
                  <Btn onPress={() => setStep(2)} className="tap text-body-sm font-bold text-brand-600">Edit</Btn>
                </Div>
                {documents.map((d) => (
                  <KeyValue
                    key={d.id}
                    label={d.label}
                    value={d.state === 'missing' && d.required === false ? 'Optional' : d.state === 'missing' || d.state === 'rejected' ? 'Needed' : d.state === 'verified' ? 'Verified' : 'Uploaded'}
                    tone={d.state === 'missing' && d.required === false ? undefined : d.state === 'missing' || d.state === 'rejected' ? 'critical' : 'success'}
                  />
                ))}
              </Card>
              <Banner
                tone="brand"
                icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.2} />}
                title="You can set up your profile meanwhile"
                body="Consultations become bookable only once verification is complete."
              />
            </>
          )}
        </Div>

        <StickyBar>
            <Div className="gap-2.5">
              {step === 1 ? (
                <Button onClick={details.submit} loading={details.form.formState.isSubmitting}>
                  Save and continue
                </Button>
              ) : step === 2 ? (
                <Button
                  onClick={() => {
                    if (missing > 0) showToast(`${missing} document${missing > 1 ? 's' : ''} still required`, 'critical')
                    else if (fromHome) nav.back()
                    else setStep(3)
                  }}
                >
                  Continue
                </Button>
              ) : (
                <Button onClick={submitForReview} loading={resubmitting}>
                  {LIVE && serverStatus === 'draft' ? 'Submit for review' : LIVE && serverStatus === 'rejected' ? 'Apply again' : 'Resubmit for review'}
                </Button>
              )}
              <Button variant="text" onClick={() => nav.navigate('dr-support', { from: 'dr-verification' })}>
                Contact verification support
              </Button>
            </Div>
          </StickyBar>
        {incompleteSheet}
      </Screen>
    )
  }

  /* ------------------------------------------------- submitted: where it stands */
  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Professional verification" />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        {/* Long-press switches status; the demo has no reviewer to change it. */}
        <Div
          className="overflow-hidden rounded-tile bg-ink-900 p-4 shadow-card"
          onPress={() => undefined}
          onLongPress={() => setStatus(NEXT_STATUS[status])}
        >
          <Div className="flex-row items-start gap-3.5">
            <Span className={`flex-col h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] ${card.iconWrap}`}>
              <card.Icon className={`h-[19px] w-[19px] ${card.iconClass}`} strokeWidth={2.2} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-title-sm text-white">{card.title}</P>
              <P className="mt-1 text-body-sm leading-[19px] text-white/60">{statusBody()}</P>
            </Div>
          </Div>
          <Div className="mt-4">
            <Div className="h-[5px] w-full overflow-hidden rounded-full bg-white/15">
              <Div className={`h-full rounded-full ${card.bar}`} style={{ width: `${requiredDocs.length ? (done / requiredDocs.length) * 100 : 0}%` }} />
            </Div>
            <P className="mt-2 text-caption text-white/55">
              {done} of {requiredDocs.length} documents verified
            </P>
          </Div>
        </Div>

        <Card elevation="tile">
          <P className="mb-2 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Declared details</P>
          <KeyValue label="Name" value={declared.name} />
          <KeyValue label="Registration no." value={declared.regNo} />
          <KeyValue label="Council" value={declared.council} />
          <KeyValue label="Specialization" value={declared.specialization} />
          <KeyValue label="Qualification" value={declared.qualification} />
          <KeyValue label="Experience" value={declared.experience ? experienceLabel(declared.experience) : '—'} />
          <P className="mt-2 text-caption text-ink-400">
            {status === 'approved' ? 'Verified details are locked. Contact support to change them.' : 'Under review. You can change these if the review team sends the application back.'}
          </P>
        </Card>

        <Div>
          <SectionHeader title="Documents" className="!px-0 pb-2.5" />
          <DocumentsList allowReplace={false} />
        </Div>

        <Banner
          tone="brand"
          icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.2} />}
          title="You can set up your profile meanwhile"
          body="Consultations become bookable only once verification is complete."
        />
      </Div>

      <StickyBar>
        <Div className="gap-2.5">
          <Button onClick={() => nav.navigate('dr-profile-setup')}>Continue to profile</Button>
          <Button variant="text" onClick={() => nav.navigate('dr-support', { from: 'dr-verification' })}>
            Contact verification support
          </Button>
        </Div>
      </StickyBar>
      {incompleteSheet}
    </Screen>
  )
}

/** The server's field names (PUT doctor/verification/declaration) as the form's. */
const DECLARED_FIELDS: Record<string, keyof DeclaredForm> = {
  name: 'name',
  regNo: 'regNo',
  council: 'council',
  councilId: 'council',
  specialization: 'specialization',
  primarySpecialtyId: 'specialization',
  additionalSpecialtyIds: 'specialization',
  qualification: 'qualification',
  experience: 'experience',
  experienceYears: 'experience',
}

/** Which field of step 1 a failed save belongs to (a taken registration number has no field name). */
export function declaredErrorField(e: unknown): keyof DeclaredForm {
  if (e instanceof ServiceError && e.field && DECLARED_FIELDS[e.field]) return DECLARED_FIELDS[e.field]
  if (e instanceof Error && /registration number/i.test(e.message)) return 'regNo'
  return 'name'
}

/** Step 1's form: the declaration, filled in from the server's copy once it has loaded. */
function useDeclaredForm(onSaved: () => void) {
  const declared = useVerification((st) => st.declared)
  const saveDeclared = useVerification((st) => st.saveDeclared)
  const gender = useDoctor((st) => st.profile.gender)
  const values = {
    name: declared.name,
    gender: declared.gender || (gender ? gender.charAt(0).toUpperCase() + gender.slice(1) : ''),
    regNo: declared.regNo,
    council: declared.council,
    specialization: declared.specialization,
    additionalSpecializations: declared.additionalSpecializations ?? [],
    qualification: declared.qualification,
    experience: experienceLabel(declared.experience),
  }
  const form = useZodForm(declaredSchema, values)
  const key = JSON.stringify(values)
  React.useEffect(() => {
    // The application loads after the screen opens: show it, unless the doctor has started typing.
    if (!form.formState.isDirty) form.reset(JSON.parse(key))
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = form.handleSubmit(async (v: DeclaredForm) => {
    try {
      await saveDeclared({ ...v, experience: parseInt(v.experience, 10) })
      onSaved()
    } catch (e) {
      // Live: the server's message, under the field it names when it names one.
      form.setError(declaredErrorField(e), { message: e instanceof Error ? e.message : 'Could not save. Try again.' })
    }
  })
  return { form, submit }
}

/** Step 1: personal details, council registration and practice, filled in on the page. */
function DeclaredDetailsFields({ form }: { form: ReturnType<typeof useDeclaredForm>['form'] }) {
  const councils = useCouncilOptions()
  return (
    <>
      <SectionIntro
        Icon={UserRound}
        title="Your registration details"
        body="Exactly as printed on your medical council registration certificate. Patients see your name, specialization and experience."
      />
      <FieldGroup Icon={UserRound} title="Personal">
        <FormInput control={form.control} name="name" label="Full name" required hint="With the title, e.g. Dr. Ananya Rao" />
        <FormSelect control={form.control} name="gender" label="Gender" required options={[...GENDER_OPTIONS]} />
      </FieldGroup>
      <FieldGroup Icon={Building2} title="Medical council registration">
        <FormInput control={form.control} name="regNo" label="Registration number" required hint="e.g. TSMC/FMR/48219" autoCapitalize="characters" />
        <FormSelect control={form.control} name="council" label="Medical council" required options={councils} />
      </FieldGroup>
      <FieldGroup Icon={Award} title="Practice">
        <SpecializationPicker control={form.control} />
        <QualificationPicker control={form.control} name="qualification" />
        <FormSelect control={form.control} name="experience" label="Experience" required options={EXPERIENCE_OPTIONS} />
      </FieldGroup>
    </>
  )
}

/** The medical councils KDC+ accepts: the server's active list when live (admins add and retire them), the bundled one in demo. */
function useCouncilOptions(): string[] {
  const q = useQuery({
    queryKey: ['public-councils'],
    queryFn: () => request<{ name: string }[]>('GET', 'public/councils', undefined, { auth: false }),
    enabled: LIVE,
    staleTime: 60 * 60_000,
  })
  return LIVE && q.data?.length ? q.data.map((c) => c.name) : [...COUNCILS]
}

/** The specializations KDC+ offers: the server's list when live (so choices always match), the bundled one in demo. */
function useSpecializationOptions(): string[] {
  const q = useQuery({
    queryKey: ['public-specialties'],
    queryFn: () => request<{ name: string }[]>('GET', 'public/specialties', undefined, { auth: false }),
    enabled: LIVE,
    staleTime: 60 * 60_000,
  })
  return LIVE && q.data?.length ? q.data.map((s) => s.name) : [...SPECIALIZATIONS]
}

/**
 * Specializations as several choices. The first chosen is the main one (the title patients see,
 * e.g. "Cardiologist"); any other can be made main. Up to 5 in all.
 */
function SpecializationPicker({ control }: { control: any }) {
  const options = useSpecializationOptions()
  const { field: main, fieldState } = useController({ control, name: 'specialization' })
  const { field: more } = useController({ control, name: 'additionalSpecializations' })
  const chosen: string[] = [main.value, ...(more.value ?? [])].filter(Boolean)
  const setChosen = (next: string[]) => {
    main.onChange(next[0] ?? '')
    more.onChange(next.slice(1))
  }
  const toggle = (s: string) => {
    if (chosen.includes(s)) setChosen(chosen.filter((x) => x !== s))
    else if (chosen.length >= 5) showToast('Choose up to 5 specializations', 'info')
    else setChosen([...chosen, s])
  }
  const makeMain = (s: string) => setChosen([s, ...chosen.filter((x) => x !== s)])
  return (
    <Div>
      <P className="block text-body-sm font-semibold text-ink-600">
        Specializations <Span className="text-critical-600">*</Span>
      </P>
      <P className="mt-0.5 text-caption text-ink-400">Select all you practise (up to 5). Patients find you under each one.</P>
      <Div className="mt-2.5 flex-row flex-wrap gap-2">
        {options.map((s) => {
          const on = chosen.includes(s)
          const isMain = chosen[0] === s
          return (
            <Btn
              key={s}
              onPress={() => toggle(s)}
              accessibilityLabel={`${s}${isMain ? ', main specialization' : on ? ', selected' : ''}`}
              className={`tap flex-row items-center gap-1.5 rounded-chip px-3.5 py-2 ${on ? 'bg-brand-600' : 'bg-white ring-1 ring-inset ring-ink-200'}`}
            >
              {on && <Check className="h-[13px] w-[13px] text-white" strokeWidth={3} />}
              <Span className={`text-body-sm font-bold ${on ? 'text-white' : 'text-ink-700'}`}>{s}</Span>
              {isMain && <Span className="rounded-[5px] bg-white/20 px-1.5 py-[1px] text-[9.5px] font-extrabold uppercase tracking-[.08em] text-white">Main</Span>}
            </Btn>
          )
        })}
      </Div>
      {chosen.length > 1 && (
        <Div className="mt-3 gap-1.5 rounded-tile bg-ink-50 p-3">
          <P className="text-caption font-semibold text-ink-600">Main specialization: {chosen[0]}</P>
          <P className="text-caption text-ink-400">It decides your title on your profile. Make another one main:</P>
          <Div className="mt-1 flex-row flex-wrap gap-2">
            {chosen.slice(1).map((s) => (
              <Btn key={s} onPress={() => makeMain(s)} className="tap rounded-chip bg-white px-3 py-1.5 ring-1 ring-inset ring-ink-200" accessibilityLabel={`Make ${s} the main specialization`}>
                <Span className="text-caption font-bold text-brand-600">Make {s} main</Span>
              </Btn>
            ))}
          </Div>
        </Div>
      )}
      <FieldError message={fieldState.error?.message} />
    </Div>
  )
}

/** Degrees a doctor can tick; anything else (e.g. "MD (General Medicine)") is added as its own entry. */
const DEGREES = ['MBBS', 'MD', 'MS', 'DNB', 'DM', 'MCh', 'BDS', 'MDS', 'BAMS', 'BHMS', 'DGO', 'DCH', 'DA', 'MRCP', 'FRCS', 'PhD'] as const

/**
 * Qualifications as several choices: tick the degrees, add others. Stored as the comma-separated
 * text the server keeps ("MBBS, MD (General Medicine), DM (Cardiology)").
 */
function QualificationPicker({ control, name }: { control: any; name: string }) {
  const { field, fieldState } = useController({ control, name })
  const items: string[] = String(field.value ?? '')
    .split(',')
    .map((x: string) => x.trim())
    .filter(Boolean)
  const [extra, setExtra] = React.useState('')
  const set = (next: string[]) => field.onChange(Array.from(new Set(next)).join(', '))
  const toggle = (d: string) => set(items.includes(d) ? items.filter((x) => x !== d) : [...items, d])
  const custom = items.filter((x) => !(DEGREES as readonly string[]).includes(x))
  const add = () => {
    const v = extra.trim().replace(/,/g, ' ')
    if (!v) return
    set([...items, v])
    setExtra('')
  }
  return (
    <Div>
      <P className="block text-body-sm font-semibold text-ink-600">
        Qualifications <Span className="text-critical-600">*</Span>
      </P>
      <P className="mt-0.5 text-caption text-ink-400">Select all that apply, as printed on your degree certificates.</P>
      <Div className="mt-2.5 flex-row flex-wrap gap-2">
        {DEGREES.map((d) => {
          const on = items.includes(d)
          return (
            <Btn
              key={d}
              onPress={() => toggle(d)}
              accessibilityLabel={`${d}${on ? ', selected' : ''}`}
              className={`tap flex-row items-center gap-1.5 rounded-chip px-3.5 py-2 ${on ? 'bg-brand-600' : 'bg-white ring-1 ring-inset ring-ink-200'}`}
            >
              {on && <Check className="h-[13px] w-[13px] text-white" strokeWidth={3} />}
              <Span className={`text-body-sm font-bold ${on ? 'text-white' : 'text-ink-700'}`}>{d}</Span>
            </Btn>
          )
        })}
        {custom.map((c) => (
          <Btn key={c} onPress={() => toggle(c)} accessibilityLabel={`Remove ${c}`} className="tap flex-row items-center gap-1.5 rounded-chip bg-brand-600 px-3.5 py-2">
            <Span className="text-body-sm font-bold text-white">{c}</Span>
            <X className="h-[13px] w-[13px] text-white/80" strokeWidth={3} />
          </Btn>
        ))}
      </Div>
      <Div className="mt-3 flex-row items-center gap-2">
        <Div className="h-[46px] min-w-0 flex-1 flex-row items-center rounded-ctl bg-white px-3.5 ring-1 ring-inset ring-ink-200">
          <TextField
            value={extra}
            onChangeText={setExtra}
            onSubmitEditing={add}
            placeholder="Add another, e.g. MD (General Medicine)"
            className="h-full min-w-0 flex-1 bg-transparent text-body text-ink-900"
          />
        </Div>
        <Button size="sm" block={false} variant="secondary" className="px-4" onClick={add}>
          Add
        </Button>
      </Div>
      <FieldError message={fieldState.error?.message} />
    </Div>
  )
}

const REG_STEPS = [
  { title: 'Details', hint: 'Who you are and where you are registered' },
  { title: 'Documents', hint: 'Certificates our medical team verifies' },
  { title: 'Review', hint: 'Check everything, then submit' },
] as const

/** The registration's header: dark, with the three steps (done ones can be revisited). */
function RegistrationHero({ step, onBack, onStep }: { step: 1 | 2 | 3; onBack: () => void; onStep: (n: 1 | 2 | 3) => void }) {
  return (
    <Div className="bg-ink-900 px-5 pb-6" style={{ paddingTop: DEVICE.safeTop + 8 }}>
      <Div className="flex-row items-center justify-between">
        <IconButton size={38} tone="glass" label="Back" onClick={onBack}>
          <ChevronLeft className="h-[20px] w-[20px] text-white" strokeWidth={2.4} />
        </IconButton>
        <Span className="rounded-chip bg-white/10 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[.12em] text-white/80">KDC+ for doctors</Span>
      </Div>
      <P className="mt-5 text-[11px] font-bold uppercase tracking-[.14em] text-brand-300">Step {step} of 3</P>
      <P className="mt-1 font-display text-[26px] font-extrabold leading-[31px] text-white">Doctor registration</P>
      <P className="mt-1 text-body-sm leading-[19px] text-white/60">{REG_STEPS[step - 1].hint}</P>
      <Div className="mt-5 flex-row items-start">
        {REG_STEPS.map((s, i) => {
          const n = (i + 1) as 1 | 2 | 3
          const done = n < step
          const current = n === step
          return (
            <React.Fragment key={s.title}>
              <Btn onPress={() => onStep(n)} disabled={!done} className="w-[72px] flex-col items-center gap-1.5" accessibilityLabel={`Step ${n}: ${s.title}${done ? ', done' : current ? ', current' : ''}`}>
                <Span
                  className={`flex-col h-[34px] w-[34px] items-center justify-center rounded-full ${
                    done ? 'bg-vital-500' : current ? 'bg-brand-600 ring-4 ring-brand-600/30' : 'border border-white/25 bg-white/5'
                  }`}
                >
                  {done ? (
                    <Check className="h-[16px] w-[16px] text-white" strokeWidth={3} />
                  ) : (
                    <Span className={`text-[13px] font-bold ${current ? 'text-white' : 'text-white/50'}`}>{n}</Span>
                  )}
                </Span>
                <Span className={`text-[11.5px] font-semibold ${current || done ? 'text-white' : 'text-white/45'}`}>{s.title}</Span>
              </Btn>
              {i < REG_STEPS.length - 1 && <Span className={`mt-[16px] h-[2px] flex-1 rounded-full ${n < step ? 'bg-vital-500' : 'bg-white/15'}`} />}
            </React.Fragment>
          )
        })}
      </Div>
    </Div>
  )
}

function SectionIntro({ Icon, title, body }: { Icon: typeof UserRound; title: string; body: string }) {
  return (
    <Div className="flex-row items-start gap-3">
      <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[12px] bg-brand-50">
        <Icon className="h-[19px] w-[19px] text-brand-600" strokeWidth={2.2} />
      </Span>
      <Div className="min-w-0 flex-1">
        <P className="text-title-md text-ink-900">{title}</P>
        <P className="mt-0.5 text-body-sm leading-[19px] text-ink-500">{body}</P>
      </Div>
    </Div>
  )
}

function FieldGroup({ Icon, title, children }: { Icon: typeof UserRound; title: string; children: React.ReactNode }) {
  return (
    <Card elevation="tile">
      <Div className="mb-3 flex-row items-center gap-2">
        <Icon className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
        <P className="text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">{title}</P>
      </Div>
      <Div className="gap-3.5">{children}</Div>
    </Card>
  )
}

/** The application's documents with upload, replace and remove. */
/** Live: what the server says still stops the application, each with where it is filled in. */
function MissingItemsCard({ items, fixFor }: { items: string[]; fixFor: (item: string) => { label: string; go: () => void } | null }) {
  return (
    <Card elevation="tile">
      <P className="mb-2 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Still needed before review</P>
      <Div className="gap-2">
        {items.map((item) => {
          const fix = fixFor(item)
          return (
            <Div key={item} className="flex-row items-center gap-3">
              <P className="min-w-0 flex-1 text-body-sm leading-[19px] text-ink-800">{item}</P>
              {fix && (
                <Btn onPress={fix.go} className="tap text-body-sm font-bold text-brand-600">
                  {fix.label}
                </Btn>
              )}
            </Div>
          )
        })}
      </Div>
    </Card>
  )
}

function DocumentsList({ allowReplace }: { allowReplace: boolean }) {
  const documents = useVerification((st) => st.documents)
  const uploadError = useVerification((st) => st.uploadError)
  const upload = useVerification((st) => st.upload)
  const removeDocument = useVerification((st) => st.removeDocument)
  const canSubmit = useVerification((st) => st.canSubmit)
  const [denied, setDenied] = React.useState(false)
  const pick = async (doc: VerificationDocument) => {
    const res = await pickDocument()
    if (res.status === 'picked') {
      setDenied(false)
      await upload(doc.id, res.file)
    } else if (res.status === 'denied') {
      setDenied(true)
    } else if (res.status === 'error') {
      showToast('Could not open the photo', 'critical', res.message)
    }
  }
  return (
    <Div className="gap-2">
      {documents.map((d) => {
        const st = DOC_STATE[d.state]
        const uploading = d.progress !== undefined
        const needsFile = d.state === 'missing' || d.state === 'rejected'
        // Optional and not uploaded (live: "other", only if the reviewer asks): offered, never flagged.
        const optional = d.required === false && d.state === 'missing'
        // Once sent, an optional document that was never added is not offered (the application is locked).
        if (optional && LIVE && !canSubmit) return null
        return (
          <Div key={d.id} className="rounded-tile bg-white p-3.5 shadow-tile">
            <Div className="flex-row items-center gap-3.5">
              <Span className={`flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] ${needsFile && !optional ? 'bg-critical-50' : 'bg-ink-50'}`}>
                {needsFile ? (
                  <Upload className={`h-[16px] w-[16px] ${optional ? 'text-ink-500' : 'text-critical-600'}`} strokeWidth={2.2} />
                ) : (
                  <FileCheck2 className="h-[16px] w-[16px] text-ink-500" strokeWidth={2.2} />
                )}
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="truncate text-body-lg font-semibold text-ink-900">{d.label}</P>
                {uploading ? (
                  <Div className="mt-1.5">
                    <ProgressBar pct={d.progress ?? 0} />
                    <P className="mt-1 text-caption tabular-nums text-ink-400">Uploading · {d.progress}%</P>
                  </Div>
                ) : uploadError?.id === d.id ? (
                  <P className="truncate text-caption text-critical-600">{uploadError.message}</P>
                ) : (
                  <P className="truncate text-caption text-ink-400">{d.file ? `${d.file} · ${d.size}` : optional ? 'Optional · only if the review team asks' : 'Not uploaded yet'}</P>
                )}
              </Div>
              {uploading ? null : needsFile ? (
                <Button size="sm" variant={optional ? 'tertiary' : undefined} block={false} className="px-3.5" onClick={() => pick(d)}>
                  {d.state === 'rejected' ? 'Replace' : 'Upload'}
                </Button>
              ) : (
                <Div className="flex-row shrink-0 items-center gap-2">
                  {/* Live, sent back: any document not yet verified can be swapped for a new one. */}
                  {allowReplace && d.state !== 'verified' ? (
                    <Button size="sm" variant="tertiary" block={false} className="px-3" onClick={() => pick(d)}>
                      Replace
                    </Button>
                  ) : (
                    <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                  )}
                  {d.userUploaded && (
                    <IconButton size={28} label={`Remove ${d.label}`} onClick={() => removeDocument(d.id)}>
                      <X className="h-[13px] w-[13px] text-ink-500" strokeWidth={2.6} />
                    </IconButton>
                  )}
                </Div>
              )}
            </Div>
            {/* Live: the reviewer's reason for rejecting it. */}
            {d.state === 'rejected' && d.note ? (
              <P className="mt-2.5 rounded-[10px] bg-critical-50 px-3 py-2 text-body-sm leading-[19px] text-critical-600">{d.note}</P>
            ) : null}
          </Div>
        )
      })}
      {denied && (
        <Banner
          tone="critical"
          icon={<CircleAlert className="h-[16px] w-[16px]" strokeWidth={2.2} />}
          title="Photo access is off"
          body="Allow KDC+ to use your photos in Settings to upload documents."
          action="Open Settings"
          onAction={() => Linking.openSettings()}
        />
      )}
    </Div>
  )
}

/* ============================================== 06 — Profile setup ======== */

/** Live: a value the doctor sees but changes only through verification (the server ignores edits to it here). */
export function ReadOnlyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <Div className="h-[50px] flex-row items-center rounded-ctl bg-ink-50 px-4">
        <P className="flex-1 truncate text-body text-ink-700">{value || '—'}</P>
      </Div>
    </Field>
  )
}

export function ProfileSetupScreen() {
  const nav = useNav()
  const profile = useDoctor((st) => st.profile)
  const saveProfile = useDoctor((st) => st.saveProfile)
  const hasSession = useSession((st) => Boolean(st.token))
  const [photo, setPhoto] = React.useState(profile.photo)
  const [photoFile, setPhotoFile] = React.useState<PickedFile | null>(null)
  const form = useZodForm(LIVE ? profileSetupLiveSchema : profileSetupSchema, {
    name: profile.name,
    qualification: profile.qualification,
    specialization: profile.specialization,
    experience: experienceLabel(profile.experience),
    subSpecialization: profile.subSpecialization,
    languages: profile.languages,
    clinic: profile.clinic,
    about: profile.about,
  })
  const { field: languages, fieldState: languagesState } = useController({ control: form.control, name: 'languages' })

  const changePhoto = async () => {
    const res = await pickDocument()
    if (res.status === 'picked') {
      setPhoto(res.file.uri)
      setPhotoFile(res.file)
    } else if (res.status === 'denied') showToast('Photo access is off', 'critical', 'Allow access in Settings to change your photo.')
    else if (res.status === 'error') showToast('Could not open the photo', 'critical', res.message)
  }

  const toggleLanguage = (l: string) =>
    languages.onChange(languages.value.includes(l) ? languages.value.filter((x: string) => x !== l) : [...languages.value, l])

  const submit = form.handleSubmit(async (v) => {
    try {
      // Live: a new photo is uploaded for patients to see; name, qualification and specialty change only through verification.
      if (LIVE && photoFile) await savePhotoLive(photoFile)
      await saveProfile({ ...v, experience: parseInt(v.experience, 10), photo })
    } catch (e) {
      showToast('Couldn’t save your profile', 'critical', e instanceof Error ? e.message : undefined)
      return
    }
    nav.resetTo(hasSession ? 'dr-home' : 'dr-login', 'home')
  })

  return (
    <Screen background="bg-white" padBottom={false}>
      <ScreenHeader title="Profile setup" />

      <Div className="flex-1 px-5 pb-[130px] pt-4">
        <StepBar step={4} total={4} className="mb-6" />

        <Div className=" flex-col items-center">
          <Div className="relative">
            <DoctorAvatar src={photo} name={profile.name} size={92} />
            <IconButton size={30} tone="brand" label="Change photo" onClick={changePhoto} className="absolute -bottom-1 -right-1 ring-[3px] ring-white">
              <Camera className="h-[14px] w-[14px]" strokeWidth={2.2} />
            </IconButton>
          </Div>
          <P className="mt-2.5 text-body-sm font-semibold text-brand-600">{photo ? 'Update profile photo' : 'Add a profile photo · patients see it'}</P>
          <P className="mt-1 text-caption text-ink-400">Shown to patients when they book</P>
        </Div>

        <Div className="mt-7 gap-4">
          {LIVE ? (
            <>
              <ReadOnlyField label="Full name" value={profile.name} />
              <ReadOnlyField label="Qualification" value={profile.qualification} />
              <ReadOnlyField label="Specialization" value={profile.specialization} hint="These come from your verified registration. To change them, contact support." />
              <FormSelect control={form.control} name="experience" label="Experience" required options={EXPERIENCE_OPTIONS} />
            </>
          ) : (
            <>
              <FormInput control={form.control} name="name" label="Full name" required />

              <QualificationPicker control={form.control} name="qualification" />

              <Div className=" grid-cols-2 gap-3">
                <FormSelect control={form.control} name="specialization" label="Specialization" required options={SPECIALIZATIONS} />
                <FormSelect control={form.control} name="experience" label="Experience" required options={EXPERIENCE_OPTIONS} />
              </Div>
            </>
          )}

          <FormSelect control={form.control} name="subSpecialization" label="Sub-specialization" options={subSpecializationsFor(form.watch('specialization'), profile.subSpecialization)} />

          <Field label="Languages spoken" hint="Patients filter by language." error={languagesState.error?.message}>
            <Div className="flex-row flex-wrap gap-2">
              {LANGUAGES.map((l) => {
                const on = languages.value.includes(l)
                return (
                  <Btn
                    key={l}
                    onPress={() => toggleLanguage(l)}
                    className={`tap h-[38px] rounded-chip px-3.5 text-body-sm font-semibold  ${
                      on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-700 ring-1 ring-inset  ring-ink-200'
                    }`}
                  >
                    {l}
                  </Btn>
                )
              })}
            </Div>
          </Field>

          <FormInput control={form.control} name="clinic" label="Hospital / clinic" required />

          <FormTextArea control={form.control} name="about" label="About" hint="Two or three sentences. Shown on your public profile." className="min-h-[120px]" />
        </Div>
      </Div>

      <StickyBar>
        <Button onClick={submit} loading={form.formState.isSubmitting} icon={<Check className="h-[18px] w-[18px]" strokeWidth={2.6} />}>
          Save Profile
        </Button>
      </StickyBar>
    </Screen>
  )
}

/* ========================================= 07 — Professional profile ====== */

export function ProfessionalProfileScreen() {
  const nav = useNav()
  const doctor = useDoctor((st) => st.profile)
  const qualifications = useDoctor((st) => st.qualifications)
  return (
    <Screen background="bg-canvas" padTop={false} padBottom={false} statusBackdrop="bg-ink-900">
      <Div className=" h-full overflow-y-auto pb-[120px]">
        {/* Identity band — ink, not brand blue: this is a professional record */}
        <Div className="bg-ink-900 px-5 pb-6" style={{ paddingTop: DEVICE.safeTop + 10 }}>
          <Div className="flex-row items-center justify-between">
            <Btn
              onPress={nav.back}
              accessibilityLabel="Back"
              hitSlop={4}
              className="tap flex-col h-[38px] w-[38px] items-center justify-center rounded-full bg-white/10 ring-1 ring-inset  ring-white/15"
            >
              <ChevronRight className="h-[19px] w-[19px] rotate-180 text-white" strokeWidth={2.4} />
            </Btn>
            <Logo variant="wordmark" width={52} className="rounded-[6px] bg-white px-1.5 py-1" />
          </Div>

          <Div className="mt-5 flex-row items-center gap-4">
            <DoctorAvatar src={doctor.photo} name={doctor.name} size={78} ring />
            <Div className="min-w-0 flex-1">
              <Div className="flex-row items-center gap-1.5">
                <P className="truncate text-title-md text-white">{doctor.name}</P>
                <VerifiedDoctorBadge size={16} />
              </Div>
              <P className="mt-0.5 truncate text-body-sm text-white/70">{doctor.title}</P>
              <P className="truncate text-caption text-white/45">{doctor.qualification}</P>
            </Div>
          </Div>

          <Div className="mt-4 flex-row items-center gap-2">
            <Span className="rounded-[7px] bg-white/10 px-2.5 py-[5px] text-[11px] font-semibold text-white/85">
              {doctor.experience} yrs experience
            </Span>
            <Span className="rounded-[7px] bg-white/10 px-2.5 py-[5px] text-[11px] font-semibold text-white/85">
              {doctor.consults.toLocaleString('en-IN')} consults
            </Span>
            <Span className="rounded-[7px] bg-vital-600/20 px-2.5 py-[5px] text-[11px] font-semibold text-vital-200 ring-1 ring-inset  ring-vital-500/25">
              ★ {doctor.rating}
            </Span>
          </Div>
        </Div>

        <Div className="gap-3 px-5 pt-4">
          <Card elevation="tile">
            <P className="mb-1.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">About</P>
            <P className="text-body leading-[22px] text-ink-700">{doctor.about}</P>
          </Card>

          <Card elevation="tile">
            <P className="mb-3 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Qualifications</P>
            {qualifications.map((q, i) => (
              <Div key={q.degree}>
                {i > 0 && <Divider className="my-3" />}
                <Div className="flex-row gap-3">
                  <Span className="mt-[6px] h-[6px] w-[6px] shrink-0 rounded-full bg-brand-600" />
                  <Div className="min-w-0 flex-1">
                    <P className="text-body-lg font-semibold text-ink-900">{q.degree}</P>
                    <P className="mt-0.5 text-body-sm leading-[18px] text-ink-500">{q.org}</P>
                    <P className="mt-1 text-caption tabular-nums text-ink-400">{q.years}</P>
                  </Div>
                </Div>
              </Div>
            ))}
          </Card>

          <Card elevation="tile">
            <P className="mb-3 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Experience</P>
            {/* Live: the server keeps years of practice and the hospital, not a work history (never the demo one). */}
            {(LIVE ? (doctor.experience || doctor.hospital ? [{ role: doctor.experience ? `${doctor.experience} year${doctor.experience === 1 ? '' : 's'} of practice` : 'Practising doctor', org: doctor.hospital || doctor.clinic, years: '' }] : []) : experienceHistory).map((e, i) => (
              <Div key={e.role}>
                {i > 0 && <Divider className="my-3" />}
                <Div className="flex-row gap-3">
                  <Award className="mt-[2px] h-[15px] w-[15px] shrink-0 text-ink-400" strokeWidth={2.1} />
                  <Div className="min-w-0 flex-1">
                    <P className="text-body-lg font-semibold text-ink-900">{e.role}</P>
                    <P className="mt-0.5 text-body-sm text-ink-500">{e.org}</P>
                    <P className="mt-1 text-caption tabular-nums text-ink-400">{e.years}</P>
                  </Div>
                </Div>
              </Div>
            ))}
          </Card>

          <Card elevation="tile">
            <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Clinic</P>
            <Div className="flex-row items-start gap-3">
              <Building2 className="mt-[2px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.1} />
              <Div className="min-w-0">
                <P className="text-body-lg font-semibold text-ink-900">{doctor.clinic}</P>
                <P className="mt-0.5 text-body-sm leading-[18px] text-ink-500">{doctor.addressLine ?? doctor.address}</P>
                <P className="mt-1.5 text-caption text-ink-400">{doctor.timings}</P>
              </Div>
            </Div>
            <Divider className="my-3" />
            <Div className="flex-row items-start gap-3">
              <Languages className="mt-[2px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.1} />
              <P className="text-body-sm text-ink-600">Consults in {doctor.languages.join(', ')}</P>
            </Div>
          </Card>

          <Card elevation="tile">
            <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.08em] text-ink-500">Consultation fees</P>
            <Div className=" grid-cols-2 gap-2.5">
              {(['video', 'clinic'] as const).map((m) => {
                const { Icon, label } = MODE[m]
                return (
                  <Div key={m} className="rounded-[10px] bg-ink-50 p-3">
                    <Icon className="h-[15px] w-[15px] text-ink-500" strokeWidth={2.2} />
                    <P className="mt-2 text-[11px] font-semibold text-ink-500">{label}</P>
                    <P className="mt-0.5 text-title-sm tabular-nums text-ink-900">{rupee(doctor.fees[m])}</P>
                  </Div>
                )
              })}
            </Div>
          </Card>
        </Div>
      </Div>

      <StickyBar>
        <Button
          variant="tertiary"
          onClick={() => nav.navigate('dr-profile-setup')}
          icon={<Pencil className="h-[16px] w-[16px]" strokeWidth={2.2} />}
        >
          Edit Profile
        </Button>
      </StickyBar>
    </Screen>
  )
}
