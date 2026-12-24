import {
  Badge,
  Button,
  Codicon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ModelCatalogMenu,
  type ModelMenuController,
  ModelMenuCloseContext,
  reasoningEffortLabel,
  Tip
} from '@hermes/plugin-sdk'
import { useCallback, useMemo, useRef, useState } from 'react'

import { explicitRoute, type ModelSelection } from '../model-route'
import { clampThinkingEffort, validateThinkingEffort } from '../pack-utils'
import type { ReasoningEffortValue, ServiceTierValue } from '../types'

interface ModelSlotPickerProps {
  provider: string
  model: string
  reasoningEffort?: ReasoningEffortValue | false
  serviceTier?: ServiceTierValue
  allowAuto?: boolean
  allowSpeed?: boolean
  hideMoa?: boolean
  ownerConnectionId?: string
  profile?: string
  disabled?: boolean
  onChange: (next: ModelSelection) => void
  onResetAuto?: () => void
  label?: string
}

export function ModelSlotPicker({
  provider,
  model,
  reasoningEffort = '',
  serviceTier = '',
  allowAuto = true,
  allowSpeed = false,
  ownerConnectionId,
  profile,
  disabled = false,
  onChange,
  onResetAuto,
  label
}: ModelSlotPickerProps) {
  const [open, setOpen] = useState(false)
  const pickSeq = useRef(0)

  const normEffort: ReasoningEffortValue = reasoningEffort === false ? 'none' : reasoningEffort || ''
  const isAuto = !explicitRoute(provider, model)
  const canReset = allowAuto && (model || (provider && provider !== 'auto'))

  const closeMenu = useCallback(() => setOpen(false), [])

  const thinkingIssues = useMemo(() => {
    if (isAuto) return []
    return validateThinkingEffort(provider, model, normEffort, 'reasoning_effort')
  }, [isAuto, model, normEffort, provider])

  const controller = useMemo<ModelMenuController>(() => {
    const commit = (
      row: { provider: string; model: string },
      options: Parameters<ModelMenuController['setOptions']>[0] = {},
      token?: number
    ) => {
      if (disabled || (token !== undefined && token !== pickSeq.current)) return
      const route = explicitRoute(row?.provider, row?.model)
      if (!route) return
      // Manual and options changes supersede any pending catalog completion.
      if (token === undefined) pickSeq.current += 1
      const tier = options.serviceTier ?? (options.fast === undefined ? undefined : options.fast ? 'fast' : 'normal')
      onChange({
        ...route,
        reasoning_effort: clampThinkingEffort(route.provider, route.model, options.effort ?? normEffort),
        ...(allowSpeed && tier !== undefined ? { service_tier: tier as ServiceTierValue } : {})
      })
    }
    const ctrl: ModelMenuController = {
      allowSpeed,
      beginSelect: () => {
        pickSeq.current += 1
        return pickSeq.current
      },
      current: {
        provider: isAuto ? '' : provider,
        model: isAuto ? '' : model,
        effort: normEffort,
        fast: serviceTier === 'fast' || serviceTier === 'ultrafast',
        serviceTier: serviceTier || undefined
      },
      presetFor: (p, m) => p === provider && m === model ? {
        effort: normEffort || undefined,
        fast: serviceTier === 'fast' || serviceTier === 'ultrafast',
        serviceTier: serviceTier || undefined
      } : {},
      select: (model, provider, token) => commit({ provider, model }, {}, token),
      applyPreset: (preset, row, token) => commit(row, preset, token),
      setOptions: (patch, row) => {
        // An active effort-only edit may omit BOTH fields. Never fill in a
        // missing half of a new selection from the previously active row.
        const currentOnly = row?.isActive && !row.provider && !row.model
        commit(currentOnly ? { provider, model } : row, patch)
      }
    }
    return ctrl
  }, [allowSpeed, disabled, isAuto, model, normEffort, onChange, provider, serviceTier])

  return (
    <div className="fmm-picker-row flex min-w-0 max-w-full items-center gap-1.5">
      <DropdownMenu onOpenChange={setOpen} open={open}>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={label || 'Select model'}
            className="fmm-slot-trigger"
            title={isAuto ? undefined : `${provider} / ${model}`}
            data-auto={isAuto ? 'true' : 'false'}
            disabled={disabled}
            type="button"
          >
            <Codicon name={isAuto ? 'sparkle' : 'symbol-class'} size="0.85rem" />
            {isAuto ? (
              <span>Auto (inherit primary)</span>
            ) : (
              <span className="fmm-mono fmm-mono-truncate">
                {provider} · {model}
              </span>
            )}
            {!isAuto && normEffort ? (
              <Badge size="xs" variant="muted">
                {reasoningEffortLabel(normEffort)}
              </Badge>
            ) : null}
            {!isAuto && allowSpeed && serviceTier && serviceTier !== 'normal' ? (
              <Badge size="xs" variant="default">
                {serviceTier}
              </Badge>
            ) : null}
            <Codicon className="opacity-60" name="chevron-down" size="0.8rem" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="fmm-catalog-popover" sideOffset={4}>
          <ModelMenuCloseContext.Provider value={closeMenu}>
            <ModelCatalogMenu
              controller={controller}
              includeMoa={false}
              ownerConnectionId={ownerConnectionId}
              profile={profile || 'default'}
            />
          </ModelMenuCloseContext.Provider>
        </DropdownMenuContent>
      </DropdownMenu>

      {canReset && onResetAuto ? (
        <Tip label="Reset to Auto (preserves timeout & operational flags)">
          <Button
            aria-label="Reset to Auto"
            disabled={disabled}
            onClick={() => {
              pickSeq.current += 1
              onResetAuto()
            }}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <Codicon name="discard" size="0.8rem" />
          </Button>
        </Tip>
      ) : null}

      {thinkingIssues.length > 0 ? (
        <Tip label={thinkingIssues[0].message}>
          <Button
            onClick={() => controller.setOptions({ effort: normEffort }, { provider, model, isActive: true })}
            size="xs"
            type="button"
            variant="destructiveOutline"
          >
            <Codicon name="warning" size="0.75rem" />
            <span>
              Invalid {normEffort} → Clamp to {thinkingIssues[0].suggested_effort || 'default'}
            </span>
          </Button>
        </Tip>
      ) : null}
    </div>
  )
}
