/**
 * 게임 대진표와 순위 계산. 대진표 자체는 서버(supabase/migrations/0011_games.sql)가 만들고,
 * 여기서는 코트 이름, 미리 보여줄 라운드 수, 순위처럼 화면에 보일 것만 계산한다.
 */

/** 복식이라 4명부터 칠 수 있다 */
export const DRAW_MIN = 4
export const COURTS_MAX = 8
export const COURT_NAME_MAX = 3
export const WALK_IN_NAME_MAX = 10
/** 한 조에 들어가는 가장 많은 사람. 넘으면 조를 나눈다 */
const GROUP_MAX = 16
/** 이긴 팀의 점수. 5:5면 6:5로 끝난다 */
export const WIN = 6

export interface DrawSettings {
  /** 대진표를 만들지 */
  gamesOn: boolean
  /** 코트 수 */
  courts: number
  /** 코트 번호. 넣지 않았으면 null이고, 빈 글자는 남는 번호로 채운다 */
  courtNames: string[] | null
}

export interface Player {
  id: string
  name: string
  isMe: boolean
  /** 게스트면 데려온 회원의 이름 */
  guestOf: string | null
  /** 그날 운영진이 더한 사람인지 */
  added: boolean
  /** 운영진이 뺐는지 */
  out: boolean
  /** 몇 번 시드인지. 시드가 아니면 null */
  seed: number | null
  /** 몇 조인지. 뺀 사람은 0 */
  group: number
}

export interface Game {
  id: string
  group: number
  round: number
  /** 몇 번째 코트인지. 1부터 센다 */
  court: number
  a: [string, string]
  b: [string, string]
  sa: number | null
  sb: number | null
  /** 점수를 마지막으로 적은 사람 */
  by: string
}

/** 미리 보기의 한 게임. 사람은 previewKey로 적혀 있다 */
export type PreviewGame = Pick<Game, 'group' | 'round' | 'court' | 'a' | 'b'>

/** 그날 더한 사람은 만들 때마다 id가 달라서 서버가 이름으로 적어 준다 */
export const previewKey = (p: { id: string | null; name: string }) => (p.id && !p.id.startsWith('add:') ? p.id : `add:${p.name}`)

export const isDone = (g: Game) => g.sa !== null && g.sb !== null
export const sideOf = (g: Game, id: string): 'a' | 'b' | null => (g.a.includes(id) ? 'a' : g.b.includes(id) ? 'b' : null)

/** 조마다 몇 명인지. 되도록 똑같이 나눈다 */
export function groupSizes(people: number): number[] {
  const groups = Math.max(1, Math.ceil(people / GROUP_MAX))
  return Array.from({ length: groups }, (_, i) => Math.floor(people / groups) + (i < people % groups ? 1 : 0))
}

/** 한 번에 쓸 수 있는 코트 수. 사람이 모자라면 코트가 남는다 */
export function usableCourts(people: number, courts: number): number {
  return Math.min(courts, groupSizes(people).reduce((sum, n) => sum + Math.floor(n / 4), 0))
}

/** 몇 라운드인지. 4명은 세 게임, 5명부터는 한 사람이 네 게임씩 친다. 조를 나누면 한 라운드 더 걸릴 수 있다 */
export function roundCount(people: number, courts: number): number {
  const usable = usableCourts(people, courts)
  return usable === 0 ? 0 : Math.ceil((people === 4 ? 3 : people) / usable)
}

/** 시드를 몇 명까지 고를 수 있는지 */
export function seedMax(people: number): number {
  const one = (n: number) => (n < 6 ? 0 : n <= 8 ? 2 : n <= 10 ? 3 : n <= 14 ? 4 : n === 15 ? 5 : 6)
  return groupSizes(people).reduce((sum, n) => sum + one(n), 0)
}

const COUNT_WORDS = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟']
/** "두 조", "세 조" */
export const groupsText = (n: number) => `${COUNT_WORDS[n] ?? n} 조`

/** 화면에 보일 코트 번호. 비어 있는 칸은 쓰지 않은 번호로 1번부터 채운다 */
export function courtLabels({ courts, courtNames }: Pick<DrawSettings, 'courts' | 'courtNames'>): string[] {
  const names = Array.from({ length: courts }, (_, i) => courtNames?.[i]?.trim() ?? '')
  const free = Array.from({ length: courts * 2 }, (_, i) => String(i + 1)).filter((n) => !names.includes(n))
  return names.map((n) => n || free.shift()!)
}

/** 두 번 넘게 적은 코트 번호 */
export function repeatedNames(names: string[]): string[] {
  return names.filter((n, i) => n !== '' && names.indexOf(n) !== i)
}

/** 장소 뒤에 붙일 코트 번호. "5, 6, 7번 코트". 번호를 넣지 않았거나 장소에 이미 적혀 있으면 빈 글자 */
export function courtsText(m: DrawSettings & { place: string }): string {
  if (!m.gamesOn || !m.courtNames?.some((n) => n.trim())) return ''
  const names = courtLabels(m)
  const text = `${names.join(', ')}${names.every((n) => /^\d+$/.test(n)) ? '번' : ''} 코트`
  return m.place.replace(/\s/g, '').includes(text.replace(/\s/g, '')) ? '' : text
}

export interface Standing {
  id: string
  /** 순위. 승수와 득실차, 총득점이 모두 같으면 같은 순위다 */
  no: number
  win: number
  loss: number
  /** 득실차 */
  diff: number
  /** 총득점 */
  points: number
}

/** 순위. 승수, 득실차, 총득점 순으로 정한다. 점수가 없는 게임은 세지 않는다 */
export function standings(ids: string[], games: Game[]): Standing[] {
  const rows = new Map(ids.map((id) => [id, { id, no: 0, win: 0, loss: 0, diff: 0, points: 0 }]))
  for (const g of games) {
    if (g.sa === null || g.sb === null) continue
    for (const [team, mine, theirs] of [[g.a, g.sa, g.sb], [g.b, g.sb, g.sa]] as const) {
      for (const id of team) {
        const row = rows.get(id)
        if (!row) continue
        row.points += mine
        row.diff += mine - theirs
        if (mine > theirs) row.win += 1
        else row.loss += 1
      }
    }
  }
  const compare = (x: Standing, y: Standing) => y.win - x.win || y.diff - x.diff || y.points - x.points
  const sorted = [...rows.values()].sort(compare)
  sorted.forEach((row, i) => {
    row.no = i > 0 && compare(sorted[i - 1], row) === 0 ? sorted[i - 1].no : i + 1
  })
  return sorted
}

export const signed = (n: number) => (n > 0 ? `+${n}` : String(n))

/** 아직 점수가 없는 첫 라운드. 모두 끝났으면 null */
export function currentRound(games: Game[]): number | null {
  const left = games.filter((g) => !isDone(g)).map((g) => g.round)
  return left.length > 0 ? Math.min(...left) : null
}

export interface RoundTab {
  round: number
  /** 내 점수나 내 코트. 대진표에 내가 없으면 끝남, 지금, 예정 */
  word: string
  /** 라운드의 게임이 모두 끝났는지 */
  over: boolean
  now: boolean
}

/** 라운드 버튼. 끝난 라운드는 내 점수를, 남은 라운드는 내가 갈 코트를 보여준다 */
export function roundTabs(games: Game[], me: string | null, labels: string[], started: boolean): RoundTab[] {
  const last = Math.max(0, ...games.map((g) => g.round))
  const current = currentRound(games)
  const going = started || games.some(isDone)
  return Array.from({ length: last }, (_, i) => i + 1).map((round) => {
    const list = games.filter((g) => g.round === round)
    const over = list.every(isDone)
    const now = going && round === current
    let word = over ? '끝남' : now ? '지금' : '예정'
    if (me) {
      const mine = list.find((g) => sideOf(g, me))
      if (!mine) word = '쉼'
      else if (mine.sa === null || mine.sb === null) word = `${labelOf(labels, mine.court)}코트`
      else {
        const [us, them] = sideOf(mine, me) === 'a' ? [mine.sa, mine.sb] : [mine.sb, mine.sa]
        word = `${us}:${them} ${us > them ? '승' : '패'}`
      }
    }
    return { round, word, over, now }
  })
}

/** 코트 수를 줄인 뒤에도 이미 친 게임의 코트는 보여야 한다 */
export const labelOf = (labels: string[], court: number) => labels[court - 1] ?? String(court)
