import { z } from 'zod'
import { googleFontSpec, exportGoogleFont } from './google-fonts.ts'
import { fontSearchArgs, searchFonts } from './font-search.ts'
import { comparisonOps, comparisonOperation } from './comparison-pack.ts'
import { designSyncOps, designSyncOperation } from './design-sync.ts'
import { artSpec, exportArt } from './illustration-kit.ts'
import { revision, slug } from './validate.ts'
import { exportType, typeSpec } from './font-tools.ts'
import { readExport, exportArgs } from './studio-export.ts'
import { journeyLab, journeyArgs } from './journey-lab.ts'
import { productReview, reviewArgs } from './product-review.ts'
import type { Store } from './store.ts'
const scope = { id: slug, revision: revision.optional() }
const out = z.string().min(1).max(4096)
export const studioOps = {
  'google-fonts': [
    'Find Google Fonts by family, script, and category. Inspect weights, licenses and offline availability.',
    fontSearchArgs,
  ],
  'google-font': [
    'Export an actual Google Fonts family and license to a new folder. Only pinned font files are fetched.',
    { spec: googleFontSpec, out },
  ],
  ...comparisonOps,
  ...designSyncOps,
  illustrate: [
    'Generate themed SVG illustrations from original scenes and custom vector layers.',
    { spec: artSpec, out },
  ],
  'product-review': [
    'Plan distinct task approaches. Compare verified screen structure, brand evidence and changes at equivalent targets.',
    { ...scope, ...reviewArgs },
  ],
  'journey-lab': [
    'Exercise interruptions and recovery offline. Return observed differences and replayable simulation steps.',
    { ...scope, ...journeyArgs },
  ],
  'studio-asset': [
    'Verify the ticket and complete file inventory from a shared local creative export.',
    exportArgs,
  ],
  'type-kit': [
    'Generate an Arabic and Latin variable type family, named instances, license, CSS and proof.',
    { spec: typeSpec, out },
  ],
} as const
export async function studioOperation(store: Store, op: string, a: any, access: (path: string) => string) {
  const { id, revision: rev, ...args } = a
  if (Object.hasOwn(comparisonOps, op)) return comparisonOperation(store, op, a, access)
  if (Object.hasOwn(designSyncOps, op)) return designSyncOperation(store, op, a, access)
  switch (op) {
    case 'google-fonts':
      return searchFonts(a)
    case 'google-font':
      return exportGoogleFont(store, a.spec, access(a.out))
    case 'illustrate':
      return exportArt(a.spec, access(a.out))
    case 'type-kit':
      return exportType(a.spec, access(a.out))
    case 'studio-asset':
      return readExport(store, a)
    case 'journey-lab':
      return journeyLab(store, id, rev ?? store.summary(id).revision, args)
    case 'product-review':
      return productReview(store, id, rev ?? store.summary(id).revision, args)
    default:
      throw Error('Unknown studio operation')
  }
}
