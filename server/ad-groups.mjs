import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export const EMPLOYEE_ID_PATTERN = /^[A-Za-z0-9._-]{1,32}$/

// Uses the built-in ADSI searcher so the RSAT ActiveDirectory module is not required.
// The ID is passed through an environment variable (and validated), never interpolated into the script.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$id = $env:DAYLY_USER_ID
$nested = $env:DAYLY_NESTED -eq '1'
# Try the default domain first, then explicit ones (set DAYLY_AD_DOMAIN to force one).
$candidates = @($env:DAYLY_AD_DOMAIN, '', $env:USERDNSDOMAIN, $env:USERDOMAIN) | Where-Object { $_ -ne $null } | Select-Object -Unique
$user = $null; $root = $null; $lastError = $null
foreach ($candidate in $candidates) {
  try {
    $root = if ($candidate) { [ADSI]"LDAP://$candidate" } else { $null }
    $searcher = New-Object System.DirectoryServices.DirectorySearcher
    if ($root) { $searcher.SearchRoot = $root }
    $searcher.Filter = "(&(objectCategory=person)(objectClass=user)(sAMAccountName=$id))"
    [void]$searcher.PropertiesToLoad.AddRange(@('displayname', 'samaccountname', 'distinguishedname'))
    $user = $searcher.FindOne()
    $lastError = $null
    break
  } catch { $lastError = $_ }
}
if ($lastError) { throw "Could not contact the domain (tried: $($candidates -join ', ')). Are you on the corporate network or VPN? $($lastError.Exception.Message)" }
if (-not $user) { @{ found = $false } | ConvertTo-Json -Compress; exit 0 }
$dn = [string]$user.Properties['distinguishedname'][0]
$escaped = $dn.Replace('\\', '\\5c').Replace('*', '\\2a').Replace('(', '\\28').Replace(')', '\\29')
$rule = if ($nested) { 'member:1.2.840.113556.1.4.1941:' } else { 'member' }
$groupSearcher = New-Object System.DirectoryServices.DirectorySearcher
if ($root) { $groupSearcher.SearchRoot = $root }
$groupSearcher.Filter = "(&(objectCategory=group)($rule=$escaped))"
$groupSearcher.PageSize = 1000
[void]$groupSearcher.PropertiesToLoad.AddRange(@('name', 'description'))
$groups = foreach ($g in $groupSearcher.FindAll()) {
  $d = $g.Properties['description']
  @{ name = [string]$g.Properties['name'][0]; description = $(if ($d.Count -gt 0) { [string]$d[0] } else { '' }) }
}
$display = $user.Properties['displayname']
@{
  found = $true
  user = @{ name = $(if ($display.Count -gt 0) { [string]$display[0] } else { '' }); account = [string]$user.Properties['samaccountname'][0] }
  groups = @($groups | Sort-Object { $_.name })
} | ConvertTo-Json -Compress -Depth 4
`

export function queryGroups(employeeId, nested, run = execFile) {
  return new Promise((resolve, reject) => {
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      env: { ...process.env, DAYLY_USER_ID: employeeId, DAYLY_NESTED: nested ? '1' : '0' },
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error(String(stderr || error.message).trim()))
      try { resolve(JSON.parse(String(stdout))) } catch { reject(new Error('Unexpected response from Active Directory.')) }
    })
  })
}

export function createGroupHandler(query = queryGroups) {
  return async (request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (url.pathname !== '/api/ad-groups') return next ? next() : send(response, 404, { error: 'Not found.' })
    if (request.method !== 'GET') return send(response, 405, { error: 'Method not allowed.' })
    const userId = url.searchParams.get('employeeId') ?? ''
    if (!EMPLOYEE_ID_PATTERN.test(userId)) return send(response, 400, { error: 'Enter a valid user ID.' })
    try {
      send(response, 200, await query(userId, url.searchParams.get('nested') === '1'))
    } catch (error) {
      send(response, 500, { error: error instanceof Error ? error.message : 'Active Directory query failed.' })
    }
  }
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

export function createGroupServer(query = queryGroups) {
  return createServer(createGroupHandler(query))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3001)
  // Loopback only: the helper must never be reachable from other machines.
  createGroupServer().listen(port, '127.0.0.1', () => console.log(`AD group helper on http://127.0.0.1:${port}`))
}
