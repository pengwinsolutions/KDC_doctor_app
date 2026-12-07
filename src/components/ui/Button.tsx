import { Btn, Div, Span } from '../primitives/index'
import React from 'react'
import { Keyboard, Platform } from 'react-native'
import { footerInset } from './Screen'
import { Loader } from './Loader'
import { colors } from '../primitives/tokens'

type Variant = 'primary' | 'secondary' | 'tertiary' | 'text' | 'danger' | 'success' | 'onDark' | 'light'
type Size = 'lg' | 'md' | 'sm'

const base =
  'tap relative inline-flex flex-row  items-center justify-center gap-2 font-semibold  disabled:opacity-40'

const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white shadow-cta active:bg-brand-700',
  secondary: 'bg-brand-50 text-brand-700 active:bg-brand-100',
  tertiary: 'bg-white text-ink-800 ring-1 ring-inset  ring-ink-200 shadow-tile active:bg-ink-50',
  text: 'bg-transparent text-brand-600 active:opacity-70',
  danger: 'bg-critical-600 text-white active:bg-critical-700',
  success: 'bg-vital-600 text-white active:bg-vital-700',
  onDark: 'bg-white/14 text-white ring-1 ring-inset  ring-white/22  active:bg-white/22',
  light: 'bg-white text-ink-900 shadow-[0_8px_24px_-10px_rgba(0,0,0,.6)] active:bg-ink-50',
}

/** Variants with a filled background: their loader is white. */
const ON_FILLED = new Set<Variant>(['primary', 'danger', 'success', 'onDark'])

const sizes: Record<Size, string> = {
  lg: 'h-[54px] rounded-ctl px-6 text-body-lg',
  md: 'h-[44px] rounded-ctl px-5 text-body',
  sm: 'h-[34px] rounded-chip px-3.5 text-body-sm',
}

export function Button({
  children,
  variant = 'primary',
  size = 'lg',
  block = true,
  loading = false,
  icon,
  iconRight,
  className = '',
  fit = false,
  ...rest
}: Record<string, any> & {
  variant?: Variant
  size?: Size
  block?: boolean
  loading?: boolean
  /** Keep the label on one line, shrinking it a little when space is tight (small side-by-side buttons). */
  fit?: boolean
  icon?: React.ReactNode
  iconRight?: React.ReactNode
}) {
  return (
    <Btn
      className={`${base} ${variants[variant]} ${sizes[size]} ${block ? 'w-full' : ''} ${
        variant === 'text' ? '' : ''
      } ${className}`}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? (
        <Loader size="sm" color={ON_FILLED.has(variant) ? '#FFFFFF' : colors['brand-600']} />
      ) : (
        <>
          {icon}
          {fit ? (
            <Span numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {children}
            </Span>
          ) : (
            <Span>{children}</Span>
          )}
          {iconRight}
        </>
      )}
    </Btn>
  )
}

/** Circular icon-only control (call controls, close buttons, steppers). */
export function IconButton({
  children,
  size = 44,
  tone = 'neutral',
  className = '',
  label,
  ...rest
}: Record<string, any> & {
  size?: number
  tone?: 'neutral' | 'brand' | 'danger' | 'glass' | 'glassActive' | 'success'
  label?: string
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-ink-50 text-ink-700 active:bg-ink-100',
    brand: 'bg-brand-600 text-white shadow-cta',
    danger: 'bg-critical-600 text-white',
    success: 'bg-vital-600 text-white',
    glass: 'bg-white/14 text-white ring-1 ring-inset  ring-white/20 ',
    glassActive: 'bg-white text-ink-900',
  }
  return (
    <Btn
      className={`tap flex-col shrink-0 items-center justify-center rounded-full ${tones[tone]} ${className}`}
      style={{ width: size, height: size }}
      // Icon-only: the label is what screen readers announce.
      accessibilityLabel={label}
      {...rest}
    >
      {children}
    </Btn>
  )
}

/** Sticky bottom action bar — the standard place for a screen's primary CTA. */
/** The keyboard's height while it's open (0 when closed, or when not `enabled`). */
function useKeyboardHeight(enabled: boolean) {
  const [height, setHeight] = React.useState(0)
  React.useEffect(() => {
    if (!enabled) return
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setHeight(e.endCoordinates.height))
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [enabled])
  return height
}

export function StickyBar({
  children,
  className = '',
  blur: _blur = true,
  aboveKeyboard = false,
}: {
  children: React.ReactNode
  className?: string
  blur?: boolean
  /** For a bar holding a text field (a reply box): it rides on top of the keyboard while typing. */
  aboveKeyboard?: boolean
}) {
  const keyboard = useKeyboardHeight(aboveKeyboard)
  return (
    <Div
      className={`absolute inset-x-0 bottom-0 z-30 border-t border-ink-100 px-5 pt-3.5 ${
        // Solid: React Native has no backdrop blur, so a see-through bar shows the page behind it.
        'bg-white'
      } ${className}`}
      style={keyboard ? { bottom: keyboard, paddingBottom: 14 } : { paddingBottom: footerInset() }}
    >
      {children}
    </Div>
  )
}

;(StickyBar as any).overlay = true
;(StickyBar as any).footerBar = true
