import { createClient, type Session } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** false = guest-only app: no sign-in button is shown. */
export const cloudEnabled = Boolean(url && key)
const sb = cloudEnabled ? createClient(url as string, key as string) : null

export async function signUp(email: string, password: string): Promise<Session | null> {
  const { data, error } = await sb!.auth.signUp({ email, password })
  if (error) throw error
  return data.session
}

export async function signIn(email: string, password: string): Promise<Session | null> {
  const { data, error } = await sb!.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data.session
}

export const signOut = () => sb!.auth.signOut()

export async function getSession(): Promise<Session | null> {
  if (!sb) return null
  try { return (await sb.auth.getSession()).data.session } catch { return null }
}

export function onAuth(cb: (s: Session | null) => void): () => void {
  if (!sb) return () => {}
  const { data } = sb.auth.onAuthStateChange((_e, s) => cb(s))
  return () => data.subscription.unsubscribe()
}

export interface CloudBrief { id: string; savedAt: number; title: string }

export async function pushBriefs(userId: string, list: CloudBrief[]) {
  if (!sb || list.length === 0) return
  const rows = list.map((b) => ({
    user_id: userId, id: b.id, title: b.title, payload: b,
    updated_at: new Date(b.savedAt).toISOString(),
  }))
  const { error } = await sb.from('briefs').upsert(rows, { onConflict: 'user_id,id' })
  if (error) throw error
}

export async function pullBriefs(): Promise<CloudBrief[]> {
  if (!sb) return []
  const { data, error } = await sb.from('briefs').select('payload').order('updated_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((r) => r.payload as CloudBrief)
}

export async function removeBrief(userId: string, id: string) {
  if (!sb) return
  const { error } = await sb.from('briefs').delete().eq('user_id', userId).eq('id', id)
  if (error) throw error
}
