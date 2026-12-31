import type { DesktopConnectionKind, PluginProfileRoute } from '@hermes/plugin-sdk'

export type PlaneKey = 'auxiliary' | 'delegation' | 'moa' | 'model' | 'fallback_providers' | 'providers'

export type MergeMode = 'patch' | 'replace'

export type PackScope = Record<PlaneKey, boolean>
export type PackMergeMode = Record<PlaneKey, MergeMode>

export type ReasoningEffortValue =
  | ''
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'ultra'

export type ApiModeValue = '' | 'chat_completions' | 'anthropic_messages' | 'codex_responses'

export type ServiceTierValue = '' | 'normal' | 'fast' | 'ultrafast'

export interface FallbackProviderEntry {
  provider?: string
  model: string
  base_url?: string
  reasoning_effort?: ReasoningEffortValue
  api_key?: string
}

export interface AuxSlotConfig {
  provider: string
  model: string
  base_url?: string
  api_key?: string
  timeout?: number | null
  download_timeout?: number | null
  no_progress_timeout?: number | null
  reasoning_effort?: ReasoningEffortValue | false
  extra_body?: Record<string, unknown>
  fallback_chain?: FallbackProviderEntry[]
  api_mode?: ApiModeValue
  enabled?: boolean
  model_upgrade_enabled?: boolean
  prefer_fast_model?: boolean
  language?: string
  max_input_tokens?: number | null
  [key: string]: unknown
}

export interface AuxiliaryConfig {
  transient_retries?: number
  free_only?: boolean
  openrouter_model?: string
  stream_only_base_urls?: string[]
  [slotKey: string]: unknown
}

export interface ModelMapRouteOption {
  name: string
  description: string
  provider: string
  model: string
  base_url?: string
  api_mode?: ApiModeValue
  api_key?: string
  reasoning_effort?: ReasoningEffortValue
  service_tier?: ServiceTierValue
  daybreak?: boolean
  fallback_providers?: FallbackProviderEntry[]
  [key: string]: unknown
}

export interface ModelMapPreset {
  name: string
  default: string
  options: ModelMapRouteOption[]
}

export interface ProfileRouteEntry {
  name: string
  description?: string
}

export interface DelegationConfig {
  backend: string
  model?: string
  provider?: string
  base_url?: string
  api_mode?: ApiModeValue
  reasoning_effort?: ReasoningEffortValue
  fallback_providers?: FallbackProviderEntry[] | null
  max_concurrent_children?: number | null
  max_iterations?: number | null
  max_spawn_depth?: number | null
  child_timeout_seconds?: number | null
  max_summary_chars?: number | null
  inherit_mcp_toolsets?: boolean
  backends?: {
    model_map?: {
      default: string
      active_preset: string
      options: ModelMapRouteOption[]
      presets: ModelMapPreset[]
    }
    profile_routes?: {
      default: string
      profiles: ProfileRouteEntry[]
    }
    [customBackend: string]: unknown
  }
  [key: string]: unknown
}

export interface MoaReferenceModel {
  provider: string
  model: string
  reasoning_effort?: ReasoningEffortValue
  enabled?: boolean
}

export interface MoaAggregator {
  provider: string
  model: string
  reasoning_effort?: ReasoningEffortValue
}

export interface MoaPreset {
  enabled: boolean
  reference_models: MoaReferenceModel[]
  aggregator: MoaAggregator
  reference_temperature?: number | null
  aggregator_temperature?: number | null
  reference_timeout?: number | null
  degraded_reference_policy?: 'loud' | 'silent'
  fanout?: string
}

export interface MoaConfig {
  default_preset: string
  active_preset: string
  privacy_filter: '' | 'display' | 'full'
  save_traces?: boolean
  trace_dir?: string
  presets: Record<string, MoaPreset>
  [key: string]: unknown
}

export interface ModelSectionConfig {
  default?: string
  provider?: string
  base_url?: string
  reasoning_effort?: ReasoningEffortValue
  [key: string]: unknown
}

export interface ProviderStubConfig {
  api?: string
  base_url?: string
  api_mode?: ApiModeValue
  models?: unknown
  discover_models?: boolean
  key_env?: string
  headers?: Record<string, string>
  tls?: unknown
  verify_ssl?: boolean
  [key: string]: unknown
}

export interface ModelMatrixPack {
  version: 1
  name: string
  title: string
  description: string
  created_at: string
  updated_at: string
  source_hint: string
  scope: PackScope
  merge_mode: PackMergeMode
  auxiliary: AuxiliaryConfig
  delegation: DelegationConfig
  moa: MoaConfig
  model?: ModelSectionConfig
  fallback_providers?: FallbackProviderEntry[]
  providers?: Record<string, ProviderStubConfig>
}

export interface PackSummary {
  name: string
  title: string
  description: string
  updated_at: string
  source_hint: string
  scope: PackScope
  aux_configured_count: number
  routes_count: number
  moa_presets_count: number
}

export interface ValidationIssue {
  severity: 'error' | 'warning'
  path: string
  message: string
  code: string
  suggested_effort?: ReasoningEffortValue
}

export interface FleetTarget {
  key: string
  connectionId: string
  connectionLabel: string
  connectionKind: DesktopConnectionKind
  profile: string
  targetProfile: string
  handle: string
  displayName: string
  primaryModel?: string
  reachable: boolean
  unreachableReason?: string
  primary?: boolean
  route: PluginProfileRoute
}

export interface PreflightIssue {
  severity: 'error' | 'warning'
  code:
    | 'missing_credentials'
    | 'missing_advanced_delegation'
    | 'missing_profile_route'
    | 'managed_or_locked'
    | 'thinking_bounds'
    | 'unreachable'
  message: string
  provider?: string
  plane?: PlaneKey
  canSkipPlane?: PlaneKey
  canKeepDefaultDelegation?: boolean
  canLinkAccess?: boolean
}

export interface DiffItem {
  plane: PlaneKey
  path: string
  kind: 'added' | 'changed' | 'removed'
  before: unknown
  after: unknown
}

export interface StructuralDiff {
  added: DiffItem[]
  changed: DiffItem[]
  removed: DiffItem[]
  unchanged_count: number
  total_changes: number
  by_plane: Record<PlaneKey, { added: number; changed: number; removed: number }>
}

export interface TargetInspection {
  target: FleetTarget
  ok: boolean
  error?: string
  tier: 'A' | 'B'
  mtime: number
  rawConfig: Record<string, unknown>
  normalizedAux: AuxiliaryConfig
  normalizedDelegation: DelegationConfig
  normalizedMoa: MoaConfig
  authenticatedProviders: string[]
  providerCatalogUnavailable?: boolean
  catalogProviders: Array<{
    slug: string
    name: string
    aliases?: string[]
    configured?: boolean
    auth_type?: string
  }>
  advancedDelegationActive: boolean
  availableProfilesOnMachine: string[]
  managedError: string | null
  lockedSections: string[]
  preflightIssues: PreflightIssue[]
}

export interface ProviderAccessPlan {
  mechanism?: 'env' | 'vault' | 'inherit'
  source: string
  sourceMtime: number
  targetKey: string
  targetMtime: number
  providers: string[]
}

export interface PushTargetDecision {
  accessPlan?: ProviderAccessPlan
  selected: boolean
  skipPlanes: Partial<Record<PlaneKey, boolean>>
  keepDefaultDelegation: boolean
}

export interface AgentPluginRow {
  name: string
  key?: string
  kind?: string
  status?: string
  source?: string
  catalog_name?: string
  installed_sha?: string
  pinned_sha?: string
  repo?: string
}

export interface RequiredPluginSpec {
  name: string
  key?: string
  /** Exact route IDs to verify on the destination, only for model plugins. */
  providers?: string[]
  catalogName?: string
  repo?: string
  sha?: string
  reason: string
}

export interface PushTargetOutcome {
  targetKey: string
  handle: string
  status: 'pending' | 'running' | 'verified' | 'skipped' | 'conflict' | 'error'
  tier?: 'A' | 'B'
  verified?: boolean
  writeVerified?: boolean
  message?: string
  snapshotId?: string
  newMtime?: number
  verifiedChanges?: number
  enabledPlugins?: string[]
}

export interface RollbackSnapshot {
  version: 1
  snapshot_id: string
  created_at: string
  connection_id?: string
  profile: string
  handle?: string
  label: string
  pack_name: string
  tier: 'A' | 'B'
  mtime_before: number
  mtime_after?: number
  sections: Record<string, unknown>
  had_keys: string[]
  tier_b_changes?: Array<{ key: string; before?: unknown; after?: unknown }>
}

export interface TargetGroup {
  id: string
  name: string
  targetKeys: string[]
}
