import type { CreateShiftPayload, Shift } from './types'

const BASE = '/api/shift'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(typeof body.error === 'string' ? body.error : `Request failed: ${res.status}`)
  }
  return res.json() as Promise<T>
}

export function createShift(payload: CreateShiftPayload) {
  return request<Shift>('', { method: 'POST', body: JSON.stringify(payload) })
}

export function startShift(id: string) {
  return request<{ ok: true }>(`/${id}/start`, { method: 'POST' })
}

export function pauseShift(id: string) {
  return request<{ ok: true }>(`/${id}/pause`, { method: 'POST' })
}

export function resumeShift(id: string) {
  return request<{ ok: true }>(`/${id}/resume`, { method: 'POST' })
}

export function setSpeed(id: string, speedMultiplier: number) {
  return request<{ ok: true }>(`/${id}/speed`, {
    method: 'PATCH',
    body: JSON.stringify({ speedMultiplier }),
  })
}

export function cancelShift(id: string) {
  return request<{ ok: true }>(`/${id}`, { method: 'DELETE' })
}

export function getState(id: string) {
  return request<Shift>(`/${id}/state`)
}

export function getLatest() {
  return request<Shift>('/latest')
}
