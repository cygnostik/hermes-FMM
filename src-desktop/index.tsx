import {
  atom,
  Button,
  Codicon,
  type HermesPlugin,
  host,
  ListRow,
  PALETTE_AREA,
  type PaletteContribution,
  type PluginContext,
  queryClient,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA
} from '@hermes/plugin-sdk'

import { MatrixWorkspace } from './components/MatrixWorkspace'
import { MATRIX_BASE_BUNDLES, MATRIX_SHELL_WORDING } from './i18n'
import stylesText from './styles.css'

const PLUGIN_ID = 'fleet-model-matrix'
const ROUTE_PATH = '/model-matrix'
const STYLE_ELEMENT_ID = 'fleet-model-matrix-styles'

const openPushDrawerAtom = atom(false)

function injectStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  let el = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = STYLE_ELEMENT_ID
    el.textContent = stylesText
    document.head.appendChild(el)
  }
  return () => {
    const existing = document.getElementById(STYLE_ELEMENT_ID)
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing)
    }
  }
}

function MatrixSettingsPage() {
  return (
    <div className="space-y-4">
      <div className="fmm-flat-group">
        <div className="fmm-flat-row">
          <div className="w-full">
            <ListRow
              action={
                <Button onClick={() => host.navigate(ROUTE_PATH)} size="sm" type="button" variant="default">
                  <Codicon name="layers" size="0.85rem" />
                  <span>Open Model Matrix</span>
                </Button>
              }
              description="Load live model routing from any agent, edit Auxiliary, Delegation, and MoA settings, save reusable profiles, and push or roll back across local profiles and connected machines."
              title="Fleet Model Matrix Workspace"
            />
          </div>
        </div>
        <div className="fmm-flat-row">
          <div className="w-full">
            <ListRow
              action={
                <Button
                  onClick={() => {
                    openPushDrawerAtom.set(true)
                    host.navigate(ROUTE_PATH)
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <Codicon name="cloud-upload" size="0.85rem" />
                  <span>Push to Agents…</span>
                </Button>
              }
              description="Choose destination agents, run preflight credential and plugin checks, push settings, and verify readback across your fleet."
              title="Push Settings to Agents"
            />
          </div>
        </div>
      </div>

      <div className="fmm-banner-info">
        <Codicon name="info" size="0.9rem" />
        <span>
          Changes apply immediately to new sessions and auxiliary calls; active chat sessions keep cached delegate_task tool schemas until /new or /reset.
        </span>
      </div>
    </div>
  )
}

const plugin: HermesPlugin = {
  id: PLUGIN_ID,
  name: 'Fleet Model Matrix',
  description:
    'Load, edit, save, push, and roll back Auxiliary, Delegation, and MoA model routing across local profiles and connected machines.',
  register(ctx: PluginContext) {
    const disposeStyles = injectStyles()
    ctx.onDispose(disposeStyles)

    ctx.i18n.register(MATRIX_BASE_BUNDLES, MATRIX_SHELL_WORDING)

    ctx.register({
      id: 'route',
      area: ROUTES_AREA,
      title: 'Fleet Model Matrix',
      data: { path: ROUTE_PATH },
      render: () => <MatrixWorkspace ctx={ctx} pushDrawerAtom={openPushDrawerAtom} />
    })

    // Omit `tier` so Model Matrix is visible in both Simple and Advanced interface modes
    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      order: 65,
      data: {
        codicon: 'layers',
        label: ctx.i18n.t('plugin.navLabel'),
        path: ROUTE_PATH
      }
    })

    const openContrib: PaletteContribution = {
      id: 'palette-open',
      label: ctx.i18n.t('plugin.paletteOpen'),
      keywords: ['model', 'matrix', 'auxiliary', 'delegation', 'moa', 'fleet', 'sync', 'presets'],
      run: () => host.navigate(ROUTE_PATH)
    }

    const pushContrib: PaletteContribution = {
      id: 'palette-push',
      label: ctx.i18n.t('plugin.palettePush'),
      keywords: ['push', 'fleet', 'sync', 'model', 'matrix'],
      run: () => {
        openPushDrawerAtom.set(true)
        host.navigate(ROUTE_PATH)
      }
    }

    ctx.register({
      id: 'palette-open',
      area: PALETTE_AREA,
      data: openContrib
    })

    ctx.register({
      id: 'palette-push',
      area: PALETTE_AREA,
      data: pushContrib
    })

    ctx.registerSettingsPage({
      id: 'settings',
      title: 'Fleet Model Matrix',
      icon: 'layers',
      order: 40,
      render: () => <MatrixSettingsPage />
    })

    ctx.onEvent('plugin', evt => {
      if (evt.plugin === PLUGIN_ID) {
        void queryClient.invalidateQueries({ queryKey: ['fmm-fleet-targets'] })
        void queryClient.invalidateQueries({ queryKey: ['fmm-snapshots'] })
      }
    })
  }
}

export default plugin
