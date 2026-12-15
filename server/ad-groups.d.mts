import type { IncomingMessage, Server, ServerResponse } from 'node:http'

export const EMPLOYEE_ID_PATTERN: RegExp
export function queryGroups(employeeId: string, nested: boolean): Promise<unknown>
export function createGroupHandler(query?: (employeeId: string, nested: boolean) => Promise<unknown>): (request: IncomingMessage, response: ServerResponse, next?: () => void) => Promise<void> | void
export function createGroupServer(query?: (employeeId: string, nested: boolean) => Promise<unknown>): Server
