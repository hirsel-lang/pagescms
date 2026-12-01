// Starts the M0 back end (e2e/harness/stack.ts) for the run and stops it after. `hirsel dev`
// output goes to `$TMPDIR/pagescms-e2e-dev.log`.
import { appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { startStack } from './harness/stack.ts'

export default async function globalSetup() {
  const hirsel = process.env.HIRSEL
  if (!hirsel) throw new Error('HIRSEL must name the toolchain hirsel binary (see TOOLCHAIN)')
  const log = join(tmpdir(), 'pagescms-e2e-dev.log')
  const stack = await startStack({
    hirsel,
    log: (line) => appendFileSync(log, `${line}\n`),
  })
  return () => stack.stop()
}
