import { WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import inviteSummary from '../src/start/inviteSummary.ts'

describe('inviteSummary', () => {
  const now = new Date('2026-11-24T09:00:00Z')

  it('should say the role and when to join by', () => {
    const invite = { role: WorkspaceRole.member, expires_at: '2026-12-24T09:00:00Z', member_expires_at: null }

    expect(inviteSummary(invite, now)).toBe('Standard user role · Join by 24 Dec')
  })

  it("should say when a guest's membership ends", () => {
    const invite = {
      role: WorkspaceRole.member,
      expires_at: '2026-12-24T09:00:00Z',
      member_expires_at: '2027-03-31T09:00:00Z',
    }

    expect(inviteSummary(invite, now)).toBe('Standard user role · until 31 Mar 2027 · Join by 24 Dec')
  })

  it('should name admins', () => {
    const invite = { role: WorkspaceRole.admin, expires_at: '2026-12-01T09:00:00Z', member_expires_at: null }

    expect(inviteSummary(invite, now)).toBe('Admin role · Join by 1 Dec')
  })

  it('should say the name of the role it gives', () => {
    const invite = {
      role: WorkspaceRole.member,
      role_name: 'Manager',
      expires_at: '2026-12-24T09:00:00Z',
      member_expires_at: null,
    }

    expect(inviteSummary(invite, new Date('2026-12-20T09:00:00Z'))).toBe('Manager role · Join by 24 Dec')
  })
})
