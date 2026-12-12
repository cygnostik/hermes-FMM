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
  onChange: (next: {
    provider: string
    model: string
    reasoning_effort?: ReasoningEffortValue
    service_tier?: ServiceTierValue
  }) => void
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
  const isAuto = !provider || provider === 'auto' || (!model && allowAuto)

  const closeMenu = useCallback(() => setOpen(false), [])

  const thinkingIssues = useMemo(() => {
    if (isAuto) return []
    return validateThinkingEffort(provider, model, normEffort, 'reasoning_effort')
  }, [isAuto, model, normEffort, provider])

  const controller = useMemo<ModelMenuController>(() => {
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
      presetFor: () => ({
        effort: normEffort || undefined,
        fast: serviceTier === 'fast' || serviceTier === 'ultrafast',
        serviceTier: serviceTier || undefined
      }),
      select: (selectedModel: string, selectedProvider: string) => {
        const clamped = clampThinkingEffort(selectedProvider, selectedModel, normEffort)
        onChange({
          provider: selectedProvider,
          model: selectedModel,
          reasoning_effort: clamped,
          service_tier: serviceTier
        })
      },
      applyPreset: (preset, row) => {
        const nextEffort = (preset.effort as ReasoningEffortValue | undefined) ?? normEffort
        const clamped = clampThinkingEffort(row.provider, row.model, nextEffort)
        onChange({
          provider: row.provider,
          model: row.model,
          reasoning_effort: clamped,
          service_tier: (preset.serviceTier as ServiceTierValue | undefined) ?? (preset.fast ? 'fast' : serviceTier)
        })
      },
      setOptions: (patch, row) => {
        const nextEffort = (patch.effort as ReasoningEffortValue | undefined) ?? normEffort
        const nextTier: ServiceTierValue =
          patch.serviceTier !== undefined
            ? (patch.serviceTier as ServiceTierValue)
            : patch.fast !== undefined
              ? patch.fast
                ? 'fast'
                : 'normal'
              : serviceTier
        onChange({
          provider: row.provider || provider,
          model: row.model || model,
          reasoning_effort: nextEffort,
          service_tier: nextTier
        })
      }
    }
    return ctrl
  }, [allowSpeed, isAuto, model, normEffort, onChange, provider, serviceTier])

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

      {allowAuto && !isAuto && onResetAuto ? (
        <Tip label="Reset to Auto (preserves timeout & operational flags)">
          <Button
            aria-label="Reset to Auto"
            disabled={disabled}
            onClick={onResetAuto}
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
            onClick={() => {
              const clamped = clampThinkingEffort(provider, model, normEffort)
              onChange({ provider, model, reasoning_effort: clamped, service_tier: serviceTier })
            }}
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
