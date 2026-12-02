import React from 'react'
import { Btn, Div, P, Span } from '../primitives/index'
import { ChevronRight, Landmark } from '../primitives/icons'
import { useNav } from '../../navigation/navigation'
import { useBank } from '../../store/bank'
import { useVerification } from '../../store/verification'
import { LIVE } from '../../services/config'

/**
 * Home card for an approved doctor whose earnings can't be paid out: no bank account yet, or the
 * one on file failed verification. Hidden once an account is submitted (verifying or verified).
 */
export function BankNudge() {
  const nav = useNav()
  const approved = useVerification((s) => s.status === 'approved')
  const hasAccount = useBank((s) => s.hasAccount)
  const failure = useBank((s) => s.failure)
  if (!LIVE || !approved || (hasAccount && !failure)) return null
  const failed = Boolean(failure)
  return (
    <Btn
      onPress={() => nav.navigate(failed ? 'dr-bank' : 'dr-bank-edit')}
      accessibilityLabel={failed ? 'Bank account not verified, fix it' : 'Add your bank account for payouts'}
      className="tap mx-5 mt-4 flex-row items-center gap-3 rounded-card bg-white p-4 shadow-tile"
    >
      <Span className={`flex-col h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[12px] ${failed ? 'bg-critical-50' : 'bg-brand-50'}`}>
        <Landmark className={`h-[19px] w-[19px] ${failed ? 'text-critical-600' : 'text-brand-600'}`} strokeWidth={2.1} />
      </Span>
      <Div className="min-w-0 flex-1 items-start">
        <P className="text-left text-title-sm text-ink-900">{failed ? 'Bank account not verified' : 'Add your bank account'}</P>
        <P className="text-left text-body-sm leading-[19px] text-ink-500">
          {failed ? 'Payouts are on hold. Check the details and add the account again.' : 'Your consultation earnings are paid here. Takes a minute.'}
        </P>
      </Div>
      <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.4} />
    </Btn>
  )
}
