import { expect, it } from 'vitest'
import { navigationLinks } from './navigationLinks'

it('links by destination coordinates only, with the latitude first', () => {
  const [[, appleHref], [, googleHref]] = navigationLinks([-118.496, 34.008])
  const apple = new URL(appleHref)
  const google = new URL(googleHref)
  expect(apple.origin).toBe('https://maps.apple.com')
  expect(apple.searchParams.get('daddr')).toBe('34.008,-118.496')
  expect(apple.searchParams.has('saddr')).toBe(false)
  expect(google.origin).toBe('https://www.google.com')
  expect(google.searchParams.get('destination')).toBe('34.008,-118.496')
  expect(google.searchParams.has('origin')).toBe(false)
})
