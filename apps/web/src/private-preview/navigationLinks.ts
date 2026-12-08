import type { MapPoint } from '../MapViewport'

export function navigationLinks([longitude, latitude]: MapPoint) {
  const destination = latitude + ',' + longitude
  const apple = new URL('https://maps.apple.com/')
  apple.search = new URLSearchParams({ daddr: destination, dirflg: 'd' }).toString()
  const google = new URL('https://www.google.com/maps/dir/')
  google.search = new URLSearchParams({ api: '1', destination, travelmode: 'driving' }).toString()
  return [['Apple Maps', apple.href], ['Google Maps', google.href]] as const
}
