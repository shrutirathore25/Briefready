export type DiffLine = { t: 'same' | 'add' | 'del'; s: string }

/** Line-by-line comparison (longest common subsequence). Very large inputs fall back to a simple compare. */
export function diffLines(a: string, b: string): DiffLine[] {
  const A = a.split('\n')
  const B = b.split('\n')
  const n = A.length
  const m = B.length
  if (n * m > 1_000_000) {
    return [...A.map((s) => ({ t: 'del' as const, s })), ...B.map((s) => ({ t: 'add' as const, s }))]
  }
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ t: 'same', s: A[i] }); i++; j++ }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: 'del', s: A[i++] })
    else out.push({ t: 'add', s: B[j++] })
  }
  while (i < n) out.push({ t: 'del', s: A[i++] })
  while (j < m) out.push({ t: 'add', s: B[j++] })
  return out
}

export const diffStats = (d: DiffLine[]) => ({
  added: d.filter((x) => x.t === 'add').length,
  removed: d.filter((x) => x.t === 'del').length,
})
