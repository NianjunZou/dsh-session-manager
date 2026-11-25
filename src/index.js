/**
 * Host half for the client-only left session manager.
 *
 * The DSH bundle loader uses this package entry to register the plugin; all
 * left-session behavior is intentionally isolated in client/client.js.
 *
 * The Config is the plugin's configuration surface: the Plugins page edits
 * `indent` and `density`, the settings service stores the accepted document,
 * and the browser half reads the same value for the list's CSS properties.
 * Both fields are volatile so a save reaches the running list without a
 * restart.
 */
import z from '@deepseek-ai/schemastery'

/** Host plugin name, matching the patch row and the settings entry id. */
export const name = 'dsh-session-manager'

/** The two appearance preferences. */
export const Config = z.object({
  /** Hierarchy indent preset; the default reproduces the shipped metrics. */
  indent: z.union([
    z.const('minimal'), z.const('compact'), z.const('standard'),
    z.const('roomy'), z.const('expansive'),
  ])
    .default('standard')
    .description('Hierarchy indent: minimal, compact, standard, roomy, or expansive')
    .volatile(),
  /** Vertical gap between session rows. */
  density: z.union([z.const('compact'), z.const('standard'), z.const('roomy')])
    .default('standard')
    .description('Row spacing: compact, standard, or roomy')
    .volatile(),
  /** Rows each block shows before offering "show more". */
  pageSize: z.union([z.const(5), z.const(8), z.const(12)])
    .default(5)
    .description('Default rows per block before "show more"')
    .volatile(),
})

/** No Host-side resources: formats are read by the browser half. */
export function apply() {}
