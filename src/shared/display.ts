const DISPLAY = '/display'

/** The same note or dashboard alone on the screen, given its address. */
export const displayOf = (address: string) => `${address}${DISPLAY}`
export const isDisplay = (address: string) => address.endsWith(DISPLAY)

const DASHBOARD_ON_DISPLAY = /^([^/]+)\/display$/

/** Which dashboard an address shows, given what follows its #, and which one it puts on display. */
export function dashboardAt<Dashboard extends { id: string }>(
  hash: string,
  dashboards: readonly Dashboard[],
): { dashboard: Dashboard | undefined; onDisplay: string | null } {
  const onDisplay = DASHBOARD_ON_DISPLAY.exec(hash)?.[1] ?? null
  const found = dashboards.find(({ id }) => id === (onDisplay ?? hash))
  // The first opens in place of one that is not there. On a wall, that would pass for the right one.
  return { dashboard: found ?? (onDisplay === null ? dashboards[0] : undefined), onDisplay }
}
