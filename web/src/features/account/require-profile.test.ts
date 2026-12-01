import { describe, expect, it, vi } from 'vitest'
import {
  requireConfirmedProfile,
  profileReturnUrl,
  profileSetupHref,
} from './require-profile'

const session = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('#/place/session', () => ({ readSession: session.read }))

describe('profile confirmation routes', () => {
  it('preserves local entry links and rejects external or looping destinations', () => {
    const entry = '/pagescms/Test/main/file/publications?review=1#title'
    expect(profileSetupHref(entry)).toBe(
      `/onboarding?redirect=${encodeURIComponent(entry)}`,
    )
    for (const value of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/onboarding?redirect=/onboarding',
      '/sign-in',
      '/OnBoarding',
      '/%6Fnboarding',
    ])
      expect(profileReturnUrl(value)).toBe('/')
  })
  it('redirects only incomplete accounts', async () => {
    const auth = {
      user: {
        id: 'first',
        name: 'First',
        email: 'first@example.com',
        image: null,
        githubUsername: null,
      },
      profileCompleted: false,
      isAdmin: false,
      methods: { github: true, google: true, email: true },
    }
    session.read.mockResolvedValue(auth)
    await expect(requireConfirmedProfile('/settings')).rejects.toMatchObject({
      options: { href: '/onboarding?redirect=%2Fsettings' },
    })
    const confirmed = { ...auth, profileCompleted: true }
    session.read.mockResolvedValue(confirmed)
    await expect(requireConfirmedProfile('/settings')).resolves.toBe(confirmed)
  })
})
