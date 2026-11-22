import { spawn, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type JobKind = 'scrape' | 'upload' | 'delete' | 'paddle-upload' | 'paddle-import' | 'misspell-upload'
export type Job = {
  id: string
  kind: JobKind
  args: string[]
  lines: string[]
  status: 'running' | 'done' | 'failed' | 'stopped'
  startedAt: string
}

export class JobBusyError extends Error {}

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const MAX_LINES = 2000
const CLI: Record<JobKind, string> = {
  scrape: 'scripts/gmap.ts',
  upload: 'scripts/r2-courts.ts',
  delete: 'scripts/delete-court.ts',
  'paddle-upload': 'scripts/r2-paddles.ts',
  'paddle-import': 'scripts/import-paddle-catalog.ts',
  'misspell-upload': 'scripts/r2-misspell.ts',
}

const jobs = new Map<string, Job>()
const stopping = new Set<string>()
const procs = new Map<string, ChildProcess>()
export const jobEvents = new EventEmitter()
jobEvents.setMaxListeners(50)
let seq = 0

export function getJob(id: string): Job | undefined {
  return jobs.get(id)
}

/** Any job still alive (a stopped job counts until its process exits). Jobs all write court files, so one at a time. */
export function runningJob(): Job | undefined {
  return [...jobs.values()].find((j) => procs.has(j.id))
}

function push(job: Job, line: string) {
  job.lines.push(line)
  if (job.lines.length > MAX_LINES) job.lines.splice(0, job.lines.length - MAX_LINES)
  jobEvents.emit(`line:${job.id}`, line)
}

export function startProcess(kind: JobKind, cmd: string, args: string[]): Job {
  const busy = runningJob()
  if (busy) throw new JobBusyError(`a ${busy.kind} job is still running`)
  const job: Job = { id: `${kind}-${Date.now()}-${++seq}`, kind, args, lines: [], status: 'running', startedAt: new Date().toISOString() }
  jobs.set(job.id, job)
  const child = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, FORCE_COLOR: '0' } })
  procs.set(job.id, child)
  let buf = ''
  const onData = (d: Buffer) => {
    buf += d.toString()
    const parts = buf.split('\n')
    buf = parts.pop() ?? ''
    for (const l of parts) if (l.trim()) push(job, l)
  }
  child.stdout?.on('data', onData)
  child.stderr?.on('data', onData)
  child.on('error', (e) => push(job, `! ${e.message}`))
  child.on('close', (code) => {
    if (buf.trim()) push(job, buf)
    job.status = stopping.has(job.id) ? 'stopped' : code === 0 ? 'done' : 'failed'
    stopping.delete(job.id)
    procs.delete(job.id)
    jobEvents.emit(`end:${job.id}`, job.status)
  })
  return job
}

/** The CLIs rely on Bun (.env loading, TS). Vite itself may run under Node. */
export function bunBinary(): string {
  if (process.versions.bun) return process.execPath
  const candidates = [process.env.npm_execpath, process.env.BUN_INSTALL && join(process.env.BUN_INSTALL, 'bin/bun'), join(homedir(), '.bun/bin/bun')]
  return candidates.find((c): c is string => !!c && /bun$/.test(c) && existsSync(c)) ?? 'bun'
}

export function startJob(kind: JobKind, args: string[]): Job {
  return startProcess(kind, bunBinary(), [CLI[kind], ...args])
}

export function stopJob(id: string): boolean {
  const p = procs.get(id)
  const job = jobs.get(id)
  if (!p || !job) return false
  // Status stays 'running' (and the lock held) until the process actually exits.
  stopping.add(id)
  push(job, '! stopping…')
  p.kill('SIGTERM')
  return true
}
