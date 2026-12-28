import { useEffect, useMemo, useState } from 'react'
import { displayName, useClubs } from './clubs'
import type { Game, Player, PreviewGame } from './draw'
import type { Meeting } from './meetings'
import { call, refresh, supabase, useVersion } from './supabase'

/** 한 모임의 대진표. 서버에서 읽고, 바꿀 때는 서버의 쓰기 함수를 부른다 */

export interface Draw {
  /** 대진표에 든 사람. 운영진이 뺀 사람도 들어 있다 */
  players: Player[]
  games: Game[]
}

/** 손보기에서 보내는 한 사람. 새로 더하는 사람은 id가 없다 */
export interface DrawEdit {
  id: string | null
  name: string
  out: boolean
  /** 몇 번 시드인지. 시드가 아니면 null */
  seed: number | null
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Rows {
  meeting: string
  players: any[]
  games: any[]
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** 모임의 대진표를 읽는다. 대진표를 쓰지 않거나 마감 전이면 읽지 않고, 읽는 동안에는 null이다 */
export function useDraw(meeting: Meeting | null): Draw | null {
  const { members, myId } = useClubs()
  const version = useVersion()
  const [rows, setRows] = useState<Rows | null>(null)
  const id = meeting?.gamesOn && meeting.status === 'closed' && !meeting.canceledAt ? meeting.id : null

  useEffect(() => {
    if (!id) return
    let alive = true
    Promise.all([
      supabase.from('game_players').select('*').eq('meeting_id', id).order('person'),
      supabase.from('games').select('*').eq('meeting_id', id).order('no'),
    ]).then(([p, g]) => {
      // 잠깐 끊겼을 때는 보던 대진표를 그대로 둔다
      if (alive && p.data && g.data) setRows({ meeting: id, players: p.data, games: g.data })
    })
    return () => {
      alive = false
    }
  }, [id, version])

  return useMemo(() => {
    if (!id || rows?.meeting !== id) return null
    const people = rows.players.map((r) => {
      // 지금 회원이면 지금 이름을, 클럽에서 빠진 사람이면 만들 때의 이름을 보여준다
      const member = members.find((m) => m.id === r.user_id)
      return { row: r, name: (member?.name || r.name) as string, nick: (member ? member.nick : r.nick) as string }
    })
    return {
      players: people.map(({ row: r, name, nick }) => ({
        id: r.person,
        // 코트 그림이 좁아서 별명은 이름이 같은 사람이 있을 때만 붙인다
        name: people.filter((p) => p.name === name).length > 1 ? displayName(name, nick) : name,
        isMe: r.user_id === myId, guestOf: r.guest_of, added: r.person.startsWith('add:'),
        out: r.out, seed: r.seed ?? null, group: r.grp ?? 0,
      })),
      games: rows.games.map((r) => ({
        id: r.id, group: r.grp, round: r.round, court: r.court, a: [r.a1, r.a2], b: [r.b1, r.b2],
        sa: r.sa, sb: r.sb, by: r.scored_name ?? '',
      })),
    }
  }, [id, rows, members, myId])
}

export const saveScore = (gameId: string, sa: number, sb: number) =>
  call('set_score', { p_game: gameId, p_sa: sa, p_sb: sb }).then((r) => {
    // 그사이 대진표가 새로 만들어졌을 수 있으니 실패해도 다시 읽는다
    if (r === null) refresh()
    return r !== null
  })

/** 손보기에서 보여줄 한 사람의 순번과 지난 기록 */
export interface DrawRecord {
  person: string
  no: number
  played: number
  won: number
}

/** 대진표에 든 사람의 순번과 지난 기록. 운영진만 읽을 수 있고, 읽는 동안에는 null이다 */
export function useDrawRecords(meetingId: string | null): DrawRecord[] | null {
  const version = useVersion()
  const [records, setRecords] = useState<{ meeting: string; list: DrawRecord[] } | null>(null)
  useEffect(() => {
    if (!meetingId) return
    let alive = true
    supabase.rpc('draw_records', { p_meeting: meetingId }).then(({ data }) => {
      if (alive && data) setRecords({ meeting: meetingId, list: data })
    })
    return () => {
      alive = false
    }
  }, [meetingId, version])
  return records?.meeting === meetingId ? records.list : null
}

const peopleArg = (people: DrawEdit[]) =>
  people.map((p) => (p.id ? { person: p.id, out: p.out, seed: p.seed } : { name: p.name, out: p.out, seed: p.seed }))

/** 고른 사람으로 만들면 나올 대진표. 저장하지 않는다 */
export const previewDraw = (meetingId: string, people: DrawEdit[]) =>
  call<PreviewGame[]>('preview_draw', { p_meeting: meetingId, p_people: peopleArg(people) })

/** 미리 본 대로 대진표를 새로 만든다. 적은 점수는 지워진다. 그사이 바뀌어 미리 본 것과 달라졌으면 만들지 않는다 */
export const remakeDraw = (meetingId: string, people: DrawEdit[], seen: PreviewGame[]) =>
  call('remake_draw', { p_meeting: meetingId, p_people: peopleArg(people), p_seen: seen }).then((r) => r !== null)
