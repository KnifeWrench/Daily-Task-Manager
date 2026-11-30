import { DEFAULT_WORKING_DAYS, readPlannerData } from './tasks.ts'
import type { PlannerData } from './tasks.ts'

export const STORAGE_KEY = 'dayly.tasks.v1'
export const LOCKS_UNAVAILABLE = 'Safe saving requires a browser with Web Locks on HTTPS or localhost. You can still download a backup.'

export class PlannerConflictError extends Error {
  constructor() {
    super('Another tab changed the planner. The latest changes have been loaded. Your change was not saved; review it and try again.')
    this.name = 'PlannerConflictError'
  }
}

export function readStoredPlanner(value: string | null): PlannerData {
  return value === null ? { tasks: [], workingDays: [...DEFAULT_WORKING_DAYS] } : readPlannerData(value)
}

export function commitPlanner(storage: Pick<Storage, 'getItem' | 'setItem'>, data: PlannerData, expectedValue: string | null) {
  if (storage.getItem(STORAGE_KEY) !== expectedValue) throw new PlannerConflictError()
  const validated = readPlannerData(JSON.stringify(data))
  const value = JSON.stringify(validated)
  if (value !== expectedValue) storage.setItem(STORAGE_KEY, value)
  return { data: validated, value }
}

export async function savePlanner(data: PlannerData, expectedValue: string | null) {
  if (!navigator.locks) throw new Error(LOCKS_UNAVAILABLE)
  return navigator.locks.request(STORAGE_KEY, () => commitPlanner(localStorage, data, expectedValue))
}

export function createBackup(data: PlannerData): string {
  return JSON.stringify({
    format: 'dayly-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: readPlannerData(JSON.stringify(data)),
  }, null, 2)
}

export function readBackup(value: string): { data: PlannerData; exportedAt: string } {
  const backup: unknown = JSON.parse(value)
  if (!backup || typeof backup !== 'object' ||
    !('format' in backup) || backup.format !== 'dayly-backup' ||
    !('version' in backup) || backup.version !== 1 ||
    !('exportedAt' in backup) || typeof backup.exportedAt !== 'string' ||
    Number.isNaN(Date.parse(backup.exportedAt)) || !('data' in backup)) {
    throw new Error('This is not a supported Dayly backup (version 1).')
  }
  return { data: readPlannerData(JSON.stringify(backup.data)), exportedAt: backup.exportedAt }
}
