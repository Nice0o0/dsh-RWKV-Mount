// Browser half: the "RWKV Mount" section in Settings.
//
// Differs from dsh-rwkv-plugin's page in what it has to show. That plugin
// configures one fixed state/adapter per model; here every request picks its own
// mount, so the page has to answer a different question: *is my capability
// catalog actually loadable right now?* Every card is rendered with its live
// status (ready / missing state / missing adapter / disabled), fetched from the
// Host's `/api/rwkv-mount/catalog` route, which relays to the inference server
// because the browser usually cannot reach it.
//
// Built by scripts/build.mjs into the lazy-CJS factory DSH loads; only `react`
// is shared from the module table.

import type { Context } from '@deepseek-ai/cordis'
import { RwkvMountSettings } from './RwkvMountSettings.tsx'
import { RwkvMountTraceView } from './RwkvMountTraceView.tsx'
import { mountStyles } from './styles.ts'

/** Profile row id of the provider plugin, i.e. the settings namespace it is served under. */
export const NAMESPACE = 'rwkv-mount'

export const inject = ['slots', 'configForms', 'remote']

interface ClientServices {
  remote?: {
    settings?: {
      mutate(ns: string, ops: unknown[], revision: number | undefined): Promise<{ ok: boolean; error?: { message?: string; code?: string } }>
    }
  }
  configForms: {
    get(entryId: string): ConfigFormLike
    whileServed(namespaces: readonly string[], register: (served: ReadonlySet<string>) => () => void): () => void
  }
  slots: {
    inject(name: string, register: () => () => void): () => void
    register(options: Record<string, unknown>, component: unknown): () => void
  }
}

export interface ConfigFormSnapshot {
  status: 'loading' | 'ready' | 'unavailable'
  value: unknown
  revision: number | undefined
  writable: boolean
}

export interface ConfigFormLike {
  getSnapshot(): ConfigFormSnapshot
  subscribe(listener: () => void): () => void
  set(field: string, value: unknown): Promise<boolean>
  unset(field: string): Promise<boolean>
}

export function apply(ctx: Context): void {
  const services = ctx as unknown as ClientServices
  const form = services.configForms.get(NAMESPACE)
  // configForms.set/unset reports only true/false. After a refused write, repeat
  // the exact same op against the revision that was refused (never a newer
  // revision) so it cannot accidentally commit on a transient revision conflict.
  const explain = async (field: string, value: unknown, revision: number | undefined): Promise<string> => {
    const mutate = services.remote?.settings?.mutate
    if (mutate === undefined) return ''
    const op = value === undefined || value === ''
      ? { op: 'unset', path: [field] }
      : { op: 'set', path: [field], value }
    try {
      const result = await mutate.call(services.remote!.settings, NAMESPACE, [op], revision)
      return result.ok ? '' : result.error?.message ?? result.error?.code ?? ''
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
  }
  ctx.effect(() => mountStyles(), 'rwkv-mount: settings styles')
  ctx.effect(
    () => services.configForms.whileServed([NAMESPACE], () => services.slots.inject('settings.section', () => services.slots.register({
      name: 'settings.section',
      id: 'rwkv-mount',
      order: 15,
      label: () => 'RWKV Mount',
      inject: () => ({ form, explain }),
    }, RwkvMountSettings))),
    'rwkv-mount: settings section',
  )
  // The "RWKV" tab beside 对话 / 轨迹: the mount layer DSH's own trajectory cannot
  // show — the routing decision, the resolved state/adapter, and each step's bytes.
  ctx.effect(
    () => services.configForms.whileServed([NAMESPACE], () => services.slots.inject('conversation.view', () => services.slots.register({
      name: 'conversation.view',
      id: 'rwkv-mount-trace',
      order: 45,
      label: () => 'RWKV Mount',
      inject: (sessionId: string | undefined) => ({ session: typeof sessionId === 'string' ? sessionId : '' }),
    }, RwkvMountTraceView))),
    'rwkv-mount: trace view',
  )
}
