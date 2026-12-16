import { describe, expect, it } from 'vitest'

import { withSignedIn, without } from '../src/accountList.ts'
import accountSummaryOf from '../src/accountSummaryOf.ts'

const priya = { userId: 'priya', token: 'p1' }
const ali = { userId: 'ali', token: 'a1' }

describe('withSignedIn', () => {
  it('should add a new account at the end and open it', () => {
    expect(withSignedIn({ accounts: [priya], activeUserId: 'priya' }, ali)).toEqual({
      accounts: [priya, ali],
      activeUserId: 'ali',
    })
  })

  it('should give an account already on the phone its new token, keeping its place', () => {
    const stored = { accounts: [priya, ali], activeUserId: 'ali' }

    expect(withSignedIn(stored, { userId: 'priya', token: 'p2' })).toEqual({
      accounts: [{ userId: 'priya', token: 'p2' }, ali],
      activeUserId: 'priya',
    })
  })
})

describe('without', () => {
  it('should open the first account left when the open one goes', () => {
    expect(without({ accounts: [priya, ali], activeUserId: 'priya' }, 'priya')).toEqual({
      accounts: [ali],
      activeUserId: 'ali',
    })
  })

  it('should keep the open account when another goes', () => {
    expect(without({ accounts: [priya, ali], activeUserId: 'priya' }, 'ali')).toEqual({
      accounts: [priya],
      activeUserId: 'priya',
    })
  })

  it('should open none when the last goes', () => {
    expect(without({ accounts: [ali], activeUserId: 'ali' }, 'ali')).toEqual({ accounts: [], activeUserId: null })
  })
})

type Me = NonNullable<Parameters<typeof accountSummaryOf>[0]>

const meOf = (
  change: Partial<Me['user']>,
  organisations: Me['organisations'] = [],
  workspaces: Me['workspaces'] = [],
) => ({
  user: { email: null, name: 'Ali Khan', preferred_name: null, ...change },
  organisations,
  workspaces,
})

describe('accountSummaryOf', () => {
  it('should say an email account signs in with its email, by the name it goes by', () => {
    expect(accountSummaryOf(meOf({ email: 'parent@example.com', preferred_name: 'Pri' }))).toEqual({
      name: 'Pri',
      signsInWith: 'parent@example.com',
      isLinked: false,
    })
  })

  it('should say a linked managed account signs in with its organisation and username', () => {
    const me = meOf({}, [{ handle: 'greenfield', username: 'ali' }], [{ linked_to_user_id: 'p' }])

    expect(accountSummaryOf(me)).toEqual({ name: 'Ali Khan', signsInWith: 'greenfield / ali', isLinked: true })
  })

  it('should still name an account whose details aren’t on the device', () => {
    expect(accountSummaryOf(null)).toEqual({ name: 'Account', signsInWith: '', isLinked: false })
  })
})
