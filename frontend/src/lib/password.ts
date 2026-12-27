/** Password rules (FR-AUTH-01) and a lazily loaded zxcvbn strength estimate. */
export interface ChecklistItem {
  id: 'length' | 'score' | 'match'
  label: string
  ok: boolean
}

export const MIN_PASSWORD_LENGTH = 12
export const MIN_PASSWORD_SCORE = 3

export function passwordChecklist(password: string, confirm: string, score: number): ChecklistItem[] {
  return [
    { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters`, ok: password.length >= MIN_PASSWORD_LENGTH },
    { id: 'score', label: 'Strong enough (not a common or guessable password)', ok: score >= MIN_PASSWORD_SCORE },
    { id: 'match', label: 'Both passwords match', ok: password.length > 0 && password === confirm },
  ]
}

export function passwordOk(password: string, confirm: string, score: number): boolean {
  return passwordChecklist(password, confirm, score).every((i) => i.ok)
}

export interface Strength {
  score: number
  warning: string
  suggestions: string[]
}

type Estimator = (pw: string, inputs: string[]) => Strength
let estimator: Promise<Estimator> | null = null

/** Load zxcvbn and its dictionaries only when a password field is first used. */
export function loadEstimator(): Promise<Estimator> {
  estimator ??= (async () => {
    const [{ ZxcvbnFactory }, common, en] = await Promise.all([
      import('@zxcvbn-ts/core'),
      import('@zxcvbn-ts/language-common'),
      import('@zxcvbn-ts/language-en'),
    ])
    const factory = new ZxcvbnFactory({
      translations: en.translations,
      graphs: common.adjacencyGraphs,
      dictionary: { ...common.dictionary, ...en.dictionary },
    })
    return (pw: string, inputs: string[]) => {
      const r = factory.check(pw, inputs)
      return { score: r.score, warning: r.feedback.warning ?? '', suggestions: r.feedback.suggestions }
    }
  })()
  return estimator
}
