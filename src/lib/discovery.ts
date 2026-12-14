export interface Event {
  id: string
  title: string
  path: string
  time: string
  timeZone: string
  value: string
  source: string
  expires: string
  verified: string
  editor: string
  highlight?: { peakFeet: number; averageHigherHighFeet: number; datumUrl: string }
}

export function upcomingEvents(events: Event[], now: number): Event[] {
  return events.filter((event) => {
    const time = Date.parse(event.time), end = Date.parse(event.expires)
    return event.id && event.title && event.editor && Number.isFinite(Date.parse(event.verified)) && (event.path.startsWith('/tides/') || event.path.startsWith('/currents/')) && event.source && event.value &&
      Number.isFinite(time) && Number.isFinite(end) && now < end && time >= now && end <= time
  }).sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
}
