import { STATION_DIRECTORY, openWatersPath } from '#/lib/moved-to-openwaters'

/** Links to the station directories on openwaters.io, where the station pages live. */
export function FindWater() {
  return (
    <section className="mt-8 rounded-xl border border-sw-steel/25 p-5 print:hidden" aria-labelledby="find-water-heading">
      <h2 id="find-water-heading" className="text-xl font-semibold text-sw-paper">Find a station for your water</h2>
      <p className="mt-2 text-sm text-sw-steel">Tide and current station pages are on Open Waters, listed by country and region.</p>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
        <a className="text-sw-paper underline underline-offset-4" href={STATION_DIRECTORY}>Browse tide stations</a>
        <a className="text-sw-paper underline underline-offset-4" href={openWatersPath('/currents/')}>Browse current stations</a>
      </p>
    </section>
  )
}
