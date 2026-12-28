import { labelOf, type PreviewGame } from '../data/draw'

interface Person {
  key: string
  name: string
  /** 몇 번 시드인지. 시드가 아니면 0 */
  seed: number
}

function Team({ keys, people }: { keys: string[]; people: Person[] }) {
  const team = keys.map((key) => people.find((p) => p.key === key) ?? { key, name: '?', seed: 0 })
  const lengths = team.map((p) => p.name.length)
  // 두 이름이 한 줄에 들어가지 않으면 두 줄로 적는다. 글자 수에 맞춰 작아진다
  const tall = lengths[0] + lengths[1] > 8
  return (
    <span className={tall ? 'pair pair--tall' : 'pair'} style={{ '--len': tall ? Math.max(...lengths) + 1.5 : Math.max(6, lengths[0] + lengths[1]) } as React.CSSProperties}>
      {team.map((p) => (
        <span key={p.key}>{p.seed > 0 && <b aria-label={`${p.seed}번 시드`}>{p.seed}</b>}{p.name}</span>
      ))}
    </span>
  )
}

/** 대진표 미리 보기. 모든 라운드를 한 번에 보여준다 */
export function DrawPreview({ games, people, labels }: { games: PreviewGame[]; people: Person[]; labels: string[] }) {
  const rounds = [...new Set(games.map((g) => g.round))].sort((a, b) => a - b)
  const grouped = games.some((g) => g.group > 1)
  return rounds.map((round) => {
    const list = games.filter((g) => g.round === round).sort((a, b) => a.court - b.court)
    const resting = people.filter((p) => !list.some((g) => g.a.includes(p.key) || g.b.includes(p.key)))
    return (
      <section key={round} className="preview-round" aria-label={`${round}라운드`}>
        <h2>{round}라운드</h2>
        {list.map((g) => {
          const label = labelOf(labels, g.court)
          return (
            <div key={g.court} className="preview-game" role="group" aria-label={`${label}코트`}>
              <div className="preview-court"><strong className={label.length > 2 ? 'preview-court--long' : undefined}>{label}</strong>{grouped && <small>{g.group}조</small>}</div>
              <div className="preview-grass"><Team keys={g.a} people={people} /><Team keys={g.b} people={people} /></div>
            </div>
          )
        })}
        {resting.length > 0 && <p><strong>쉬는 사람</strong> {resting.map((p) => p.name).join(', ')}</p>}
      </section>
    )
  })
}
