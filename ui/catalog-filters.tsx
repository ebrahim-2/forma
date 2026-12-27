import { Search } from 'lucide-react'
export function SearchBox({ q, set }: { q: string; set: (v: string) => void }) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        aria-label="Find screen or state"
        value={q}
        onChange={(e) => set(e.target.value)}
        placeholder="Search screens"
      />
    </label>
  )
}
export function Filters({
  label,
  values,
  on,
  value,
}: {
  label: string
  values: [string, string][]
  on: (k: string) => void
  value: string
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => on(e.target.value)}>
      <option value="">{label}</option>
      {values.map(([k, name]) => (
        <option key={k} value={k}>
          {name}
        </option>
      ))}
    </select>
  )
}
export function Empty() {
  return (
    <div className="empty">
      <Search />
      <h3>No matches</h3>
      <p>Try a different search or filter.</p>
    </div>
  )
}
