import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export const EMPLOYEE_ID_PATTERN = /^[A-Za-z0-9._-]{1,32}$/

// The ID is passed through an environment variable, never interpolated into the script.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Import-Module ActiveDirectory
$id = $env:DAYLY_EMPLOYEE_ID
$nested = $env:DAYLY_NESTED -eq '1'
$user = Get-ADUser -Filter "EmployeeID -eq '$id'" -Properties MemberOf, DisplayName
if (-not $user) { @{ found = $false } | ConvertTo-Json -Compress; exit 0 }
if ($nested) {
  $groups = @(Get-ADGroup -LDAPFilter "(member:1.2.840.113556.1.4.1941:=$($user.DistinguishedName))" -Properties Description)
} else {
  $groups = @($user.MemberOf | Get-ADGroup -Properties Description)
}
@{
  found = $true
  user = @{ name = [string]$user.DisplayName; account = [string]$user.SamAccountName }
  groups = @($groups | Sort-Object Name | ForEach-Object { @{ name = [string]$_.Name; description = [string]$_.Description } })
} | ConvertTo-Json -Compress -Depth 4
`

export function queryGroups(employeeId, nested, run = execFile) {
  return new Promise((resolve, reject) => {
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      env: { ...process.env, DAYLY_EMPLOYEE_ID: employeeId, DAYLY_NESTED: nested ? '1' : '0' },
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error(String(stderr || error.message).trim()))
      try { resolve(JSON.parse(String(stdout))) } catch { reject(new Error('Unexpected response from Active Directory.')) }
    })
  })
}

export function createGroupServer(query = queryGroups) {
  return createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      response.end(JSON.stringify(body))
    }
    if (request.method !== 'GET' || url.pathname !== '/api/ad-groups') return send(404, { error: 'Not found.' })
    const employeeId = url.searchParams.get('employeeId') ?? ''
    if (!EMPLOYEE_ID_PATTERN.test(employeeId)) return send(400, { error: 'Enter a valid employee ID.' })
    try {
      send(200, await query(employeeId, url.searchParams.get('nested') === '1'))
    } catch (error) {
      send(500, { error: error instanceof Error ? error.message : 'Active Directory query failed.' })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3001)
  // Loopback only: the helper must never be reachable from other machines.
  createGroupServer().listen(port, '127.0.0.1', () => console.log(`AD group helper on http://127.0.0.1:${port}`))
}
