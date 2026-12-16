/** Packs data into a URL-safe token (compressed when the browser supports it). Nothing is stored on a server. */

const toB64 = (u: Uint8Array): string => {
  let bin = ''
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const fromB64 = (s: string): Uint8Array => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as unknown as BlobPart]).stream().pipeThrough(stream))
  return new Uint8Array(await out.arrayBuffer())
}

export async function encodeToken(obj: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(obj))
  if (typeof CompressionStream === 'undefined') return 'r' + toB64(raw)
  return 'z' + toB64(await pipe(raw, new CompressionStream('deflate')))
}

/** Never throws: a broken or cut-off token returns null so the page can show a friendly message. */
export async function decodeToken<T>(token: string): Promise<T | null> {
  try {
    const t = (token || '').trim()
    if (t.length < 2) return null
    const bytes = fromB64(t.slice(1))
    let raw: Uint8Array
    if (t[0] === 'z') raw = await pipe(bytes, new DecompressionStream('deflate'))
    else if (t[0] === 'r') raw = bytes
    else return null
    return JSON.parse(new TextDecoder().decode(raw)) as T
  } catch {
    return null
  }
}

/** Short fingerprint of the original message, so a reply can only be applied to the brief it belongs to. */
export function fingerprint(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/** Links longer than this are unreliable in chat apps. */
export const MAX_LINK_CHARS = 6000