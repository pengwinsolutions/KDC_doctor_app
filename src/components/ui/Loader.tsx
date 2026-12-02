/**
 * The app's one loading indicator: react-native-loader-kit's BallPulseSync in the brand blue
 * (the same indicator the patient and agent apps use).
 *
 * - `sm`: inline, inside buttons and rows. `md`: a section waiting for data. `lg`: a whole page.
 * - `label`: shown under the indicator (full-page use); screen readers hear it too.
 * Skeleton placeholders stay for list and card shapes; this is for spinners and blank waits.
 */
import React from 'react'
import { View } from 'react-native'
import LoaderKit from 'react-native-loader-kit'
import { P } from '../primitives/index'
import { colors } from '../primitives/tokens'

export type LoaderSize = 'sm' | 'md' | 'lg'

const SIZES: Record<LoaderSize, { width: number; height: number }> = {
  sm: { width: 22, height: 22 },
  md: { width: 36, height: 36 },
  lg: { width: 52, height: 52 },
}

export function Loader({
  size = 'md',
  label,
  color = colors['brand-600'],
}: {
  size?: LoaderSize
  label?: string
  /** Defaults to brand-600; white on filled buttons. */
  color?: string
}) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? 'Loading'}
      accessibilityState={{ busy: true }}
      style={{ alignItems: 'center' }}
      testID="loader"
    >
      <LoaderKit name="BallPulseSync" color={color} style={SIZES[size]} />
      {label ? <P className="mt-5 text-center text-body font-medium text-ink-500">{label}</P> : null}
    </View>
  )
}
