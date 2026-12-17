const EARTH_NM = 3440.065 // mean Earth radius in nautical miles
const rad = (d: number) => (d * Math.PI) / 180

/** Anything with a position. */
export interface Positioned {
  latitude: number
  longitude: number
}

/** Great-circle distance in nautical miles — the unit the audience navigates in. */
export function distanceNm(a: Positioned, b: Positioned): number {
  const dLat = rad(b.latitude - a.latitude)
  const dLon = rad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2
  return EARTH_NM * 2 * Math.asin(Math.sqrt(h))
}
