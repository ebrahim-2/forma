// Time offsets are minutes from 19:00. A departure includes a 15-minute table reset.
export type Area = 'Window' | 'Garden' | 'Booth'
export type Table = {
  number: number
  area: Area
  x: number
  y: number
  round?: boolean
  booked: [number, number, string][]
}

export const resetMinutes = 15
export const maxStart = 60
export const tables: Table[] = [
  {
    number: 1,
    area: 'Window',
    x: 64,
    y: 62,
    booked: [
      [-30, 30, 'Lane'],
      [105, 180, 'Wei'],
    ],
  },
  { number: 2, area: 'Booth', x: 175, y: 62, round: true, booked: [[30, 120, 'Reed']] },
  { number: 3, area: 'Garden', x: 286, y: 62, booked: [[90, 165, 'Silva']] },
  { number: 4, area: 'Window', x: 64, y: 164, round: true, booked: [[75, 165, 'Haddad']] },
  {
    number: 5,
    area: 'Booth',
    x: 175,
    y: 164,
    round: true,
    booked: [
      [-30, 45, 'Finn'],
      [120, 180, 'Idris'],
    ],
  },
  {
    number: 6,
    area: 'Garden',
    x: 286,
    y: 164,
    round: true,
    booked: [
      [-45, 0, 'Noor'],
      [150, 210, 'Tan'],
    ],
  },
  { number: 7, area: 'Window', x: 64, y: 266, booked: [[-15, 75, 'Klein']] },
  { number: 8, area: 'Booth', x: 175, y: 266, booked: [[150, 240, 'Lee']] },
]
export const time = (offset: number) =>
  String(19 + Math.floor(offset / 60)).padStart(2, '0') + ':' + String((offset + 60) % 60).padStart(2, '0')
export const free = (table: Table, start: number, duration: number) =>
  !table.booked.some(([from, to]) => start < to && start + duration + resetMinutes > from)
export const nextBooking = (table: Table, start: number) => table.booked.find(([from]) => from >= start)?.[0]
export const available = (table: Table, start: number, duration: number, conflict?: number) =>
  conflict !== table.number && free(table, start, duration)
export const pick = (choices: Table[], area: Area) =>
  choices.find((table) => table.area === area) ?? choices[0]
