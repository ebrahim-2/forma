// Print reviewed fixture hashes from trusted source alone, without opening a library.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { readSource } from '../src/validate.ts'
import { workingBrief } from '../src/language-brief.ts'
import { compileFdl, designName } from '../src/fdl-compile.ts'
import { prepare, digest } from '../src/store-history.ts'

const examples = resolve(import.meta.dirname, '..', 'examples')
const project = readSource(resolve(examples, 'service')).project
const brief = workingBrief({
  id: project.id,
  name: project.name,
  role: project.product.audience,
  task: project.brief,
  platforms: project.platforms.join(','),
})
const input = createHash('sha256')
const folder = resolve(examples, 'field-notes')
const files = {}
for (const file of readdirSync(folder).sort()) {
  if (file.startsWith('.')) continue
  const data = readFileSync(resolve(folder, file))
  input.update(file).update('\0').update(digest(data))
  if (file !== designName) files[file] = data
}
const field = compileFdl(JSON.parse(readFileSync(resolve(folder, designName))), files)
console.log("BRIEF = '" + prepare(brief, project.id) + "'")
console.log("FDL_INPUT = '" + input.digest('hex') + "'")
console.log("FDL_OUTPUT = '" + prepare(field, field.project.id) + "'")
