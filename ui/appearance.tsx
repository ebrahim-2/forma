import { useId, useSyncExternalStore } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import './appearance.css'

const choices = [
  { id: 'system', name: 'System', icon: Monitor },
  { id: 'light', name: 'Light', icon: Sun },
  { id: 'dark', name: 'Dark', icon: Moon },
] as const
type Preference = (typeof choices)[number]['id']
const key = 'forma.appearance'
const parse = (value: string | null): Preference => (value === 'light' || value === 'dark' ? value : 'system')

function saved(): Preference {
  try {
    return parse(localStorage.getItem(key))
  } catch {
    return 'system'
  }
}

// Set the shell before React mounts. OS changes only repaint the shell, leaving
// the project's explicit preview theme, canvas camera and live frames intact.
const dark = window.matchMedia('(prefers-color-scheme: dark)')
let preference = saved()
let unsaved = false
const listeners = new Set<() => void>()

function apply() {
  const system = dark.matches ? 'dark' : 'light'
  document.documentElement.dataset.appearance = preference === 'system' ? system : preference
}
function update(next: Preference, temporary = false) {
  if (next === preference && unsaved === temporary) return
  preference = next
  unsaved = temporary
  apply()
  listeners.forEach((notify) => notify())
}
function select(next: Preference) {
  try {
    localStorage.setItem(key, next)
  } catch {
    return update(next, true)
  }
  update(next)
}
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

apply()
dark.addEventListener('change', apply)
window.addEventListener('storage', (event) => {
  if (event.key === key || event.key === null) update(saved())
})

export function AppearanceNotice() {
  const temporary = useSyncExternalStore(subscribe, () => unsaved)
  if (!temporary) return null
  return (
    <div className="toast appearanceNotice">
      <span role="status">
        Device storage is unavailable. Appearance will reset when you close this window.
      </span>
      <button onClick={() => update(preference)}>Dismiss</button>
    </div>
  )
}

export const appearanceCommands = choices.map(({ id, name, icon }) => ({
  name,
  icon,
  section: 'Appearance',
  run: () => select(id),
}))

export function Appearance({ inline = false }: { inline?: boolean }) {
  const group = useId()
  const value = useSyncExternalStore(subscribe, () => preference)
  const current = choices.find((choice) => choice.id === value)!
  const Icon = current.icon
  if (inline)
    return (
      <fieldset className="appearanceOptions" aria-label="Forma appearance">
        <legend>Appearance</legend>
        <div>
          {choices.map(({ id, name }) => (
            <label key={id}>
              <input type="radio" name={group} checked={value === id} onChange={() => select(id)} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
    )
  return (
    <label className="appearancePicker" title={'Forma appearance · ' + current.name}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
      <select aria-label="Forma appearance" value={value} onChange={(e) => select(parse(e.target.value))}>
        {choices.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
