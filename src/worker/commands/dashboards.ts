import { z } from 'zod'
import { WIDTHS } from '../../shared/look.js'
import { arrangeDashboards } from '../../shared/pages.js'
import { savedIcon } from './icons.js'
import {
  checkOthers,
  checkRoom,
  parseRows,
  prepareListRecords,
  type RecordType,
  type Row,
  type StoredRecord,
} from './store.js'

const MAX_DASHBOARDS = 20

export const dashboardData = z.object({
  name: z.string().trim().min(1).max(50),
  icon: savedIcon.optional(),
  // Dashboards saved before there was a choice have none, and are full.
  width: z.enum(WIDTHS).optional().describe('How much of a wide window it uses. Without it, full.'),
})
type DashboardData = z.infer<typeof dashboardData>

export const DASHBOARD_ROOM = {
  max: MAX_DASHBOARDS,
  message: `A deck holds up to ${MAX_DASHBOARDS} dashboards.`,
}

export const dashboardType: RecordType<DashboardData> = {
  name: 'dashboard',
  table: 'dashboards',
  schema: dashboardData,
  title: ({ name }) => name,
  notSearched: ['$.width'],
  checkRestore: (db, back, draft) =>
    checkRoom(db, dashboardType, { ...DASHBOARD_ROOM, adding: draft.adding(dashboardType, back) }),
  checkTrash: (db, ids) =>
    checkOthers(db, dashboardType, ids, { message: 'A deck needs at least one dashboard.' }),
}

export const dashboardSchema = dashboardData.extend({
  id: z.string(),
  version: z.number().int(),
})

export const toDashboard = ({ id, version, data }: StoredRecord<DashboardData>) => ({
  id,
  version,
  ...data,
})

export const prepareDashboards = (db: D1Database) =>
  prepareListRecords(db, dashboardType, 'live', MAX_DASHBOARDS)

export const dashboardsFromRows = (rows: readonly Row[], order: readonly string[]) =>
  arrangeDashboards(parseRows(dashboardType, rows).reverse().map(toDashboard), order)

/** In the owner's order. Any they have not placed follow, oldest first. */
export const readDashboards = async (db: D1Database, order: readonly string[]) => {
  const { results } = await prepareDashboards(db).all<Row>()
  return dashboardsFromRows(results, order)
}
