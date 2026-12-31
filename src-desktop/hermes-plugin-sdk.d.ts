declare module '*.css' {
  const css: string
  export default css
}

declare module '@hermes/plugin-sdk' {
  import type { ComponentProps, ComponentType, Context, ReactElement, ReactNode } from 'react'

  export interface ReadableAtom<T> {
    get(): T
    listen(listener: (value: T, oldValue?: T) => void): () => void
    subscribe(listener: (value: T, oldValue?: T) => void): () => void
  }

  export interface WritableAtom<T> extends ReadableAtom<T> {
    set(value: T): void
  }

  export function atom<T>(initial: T): WritableAtom<T>
  export function computed<T>(stores: readonly ReadableAtom<unknown>[], fn: (...values: unknown[]) => T): ReadableAtom<T>
  export function useValue<T>(atom: ReadableAtom<T>): T

  export function useQuery<TData = unknown, TError = Error>(options: {
    queryKey: readonly unknown[]
    queryFn: () => Promise<TData>
    enabled?: boolean
    staleTime?: number
    refetchInterval?: number | false
    retry?: boolean | number
  }): {
    data: TData | undefined
    error: TError | null
    isLoading: boolean
    isFetching: boolean
    isSuccess: boolean
    refetch: () => Promise<unknown>
  }

  export function useMutation<TData = unknown, TError = Error, TVariables = void>(options: {
    mutationFn: (variables: TVariables) => Promise<TData>
    onSuccess?: (data: TData, variables: TVariables) => void
    onError?: (error: TError, variables: TVariables) => void
  }): {
    mutate: (variables: TVariables) => void
    mutateAsync: (variables: TVariables) => Promise<TData>
    isPending: boolean
    error: TError | null
    reset: () => void
  }

  export interface QueryClient {
    invalidateQueries(filters?: { queryKey?: readonly unknown[] }): Promise<void>
    getQueryData<T = unknown>(queryKey: readonly unknown[]): T | undefined
    setQueryData<T = unknown>(queryKey: readonly unknown[], updater: T): void
  }

  export function useQueryClient(): QueryClient
  export const queryClient: QueryClient

  export const ROUTES_AREA: 'routes'
  export const SIDEBAR_NAV_AREA: 'sidebar.nav'
  export const PALETTE_AREA: 'palette'
  export const SETTINGS_PLUGINS_AREA: 'settings.plugins'

  export interface RouteContribution {
    path: string
  }

  export interface SidebarNavContribution {
    codicon: string
    label: string
    path: string
    tier?: 'simple' | 'advanced'
  }

  export interface PaletteContribution {
    id: string
    label: string
    action?: string
    icon?: ComponentType<{ className?: string }>
    keywords?: string[]
    run: () => void
    detail?: () => string
    detailVariant?: 'muted' | 'state'
    keepOpen?: boolean
  }

  export type PluginContribution = {
    id: string
    area: string
    order?: number
    title?: string
    data?: unknown
    render?: () => ReactNode
  }

  export interface PluginStorage {
    get<T>(key: string, fallback: T): T
    set(key: string, value: unknown): void
    remove(key: string): void
  }

  export type PluginFolder = 'data' | string

  export interface PluginFileEntry {
    name: string
    path: string
    isDirectory: boolean
    size?: number
    mtimeMs?: number
  }

  export interface PluginFilesResult<T = unknown> {
    ok: boolean
    data?: T
    error?: string
  }

  export interface PluginFilesTextResult {
    ok: boolean
    text?: string
    error?: string
    message?: string
  }

  export interface PluginFiles {
    readText?(folder: PluginFolder, name: string): Promise<PluginFilesTextResult>
    writeText?(folder: PluginFolder, name: string, text: string): Promise<PluginFilesTextResult>
    trash?(folder: PluginFolder, name: string): Promise<PluginFilesTextResult>
    read?(folder: PluginFolder, relPath: string): Promise<string>
    write?(folder: PluginFolder, relPath: string, content: string): Promise<void>
    delete?(folder: PluginFolder, relPath: string): Promise<void>
    list?(folder: PluginFolder, relPath?: string): Promise<PluginFileEntry[]>
    exists?(folder: PluginFolder, relPath: string): Promise<boolean>
  }

  export type PluginMessageValue = string | ((...args: never[]) => string)
  export interface PluginMessages {
    [key: string]: PluginMessages | PluginMessageValue
  }
  export type PluginLocaleBundles = {
    [locale: string]: PluginMessages | undefined
  }
  export interface PluginShellWording {
    redesign?: PluginLocaleBundles
  }
  export type PluginTranslate = (key: string, ...args: unknown[]) => string

  export interface PluginI18n {
    register(bundles: PluginLocaleBundles, wording?: PluginShellWording): () => void
    t: PluginTranslate
    onLocaleChange(listener: () => void): () => void
  }

  export interface PluginSettingsSubpage {
    id: string
    title: string
    render: () => ReactNode
  }

  export interface PluginSettingsPage {
    id: string
    title: string
    icon?: string
    order?: number
    render: () => ReactNode
    children?: PluginSettingsSubpage[]
  }

  export interface PluginOs {
    clipboardWrite(text: string): Promise<boolean>
    pickSavePath?(options?: { defaultPath?: string; filters?: Array<{ name: string; extensions: string[] }> }): Promise<string | null>
    pickOpenPath?(options?: { filters?: Array<{ name: string; extensions: string[] }> }): Promise<string | null>
    openExternal(url: string): Promise<boolean>
  }

  export interface RpcEvent {
    type?: string
    event?: string
    plugin?: string
    payload?: Record<string, unknown>
    [key: string]: unknown
  }

  export type GatewayEventListener = (event: RpcEvent) => void

  export interface PluginContext {
    id: string
    register(contribution: PluginContribution): () => void
    registerSettingsPage(page: PluginSettingsPage): () => void
    onDispose(fn: () => void): void
    onEvent(type: string, listener: GatewayEventListener): () => void
    setTimeout(fn: () => void, ms: number): () => void
    setInterval(fn: () => void, ms: number): () => void
    rest<T = unknown>(path: string, opts?: { method?: string; body?: unknown }): Promise<T>
    storage: PluginStorage
    files?: PluginFiles
    os?: PluginOs
    i18n: PluginI18n
  }

  export interface HermesPlugin {
    id: string
    name?: string
    description?: string
    defaultEnabled?: boolean
    capabilities?: readonly string[]
    register(ctx: PluginContext): void
  }

  export type DesktopConnectionKind = 'local' | 'remote' | 'ssh' | 'cloud' | string

  export interface DesktopRegistryConnection {
    id: string
    kind: DesktopConnectionKind
    label: string
    url?: string
    host?: string
    primary?: boolean
    installId?: string
  }

  export interface DesktopRosterAgent {
    connectionId: string
    connectionKind: DesktopConnectionKind
    connectionLabel: string
    profile: string
    targetProfile?: string
    handle: string
    profileMetadata?: {
      display_name?: string
      title?: string
    }
    reachable?: boolean
  }

  export interface DesktopAgentRoster {
    agents: DesktopRosterAgent[]
    primaryConnectionId?: string
    sources: Array<{
      connectionId: string
      label: string
      kind: DesktopConnectionKind
      reachable: boolean
      error?: string
      needsSignIn?: boolean
      installId?: string
    }>
  }

  export interface PluginProfileRoute {
    connectionId: string
    mode: 'local' | 'remote'
    primary?: true
    profile: string
    targetProfile: string
  }

  export interface PluginProfileRequestOptions {
    spawnPriority?: 'background' | 'foreground'
  }

  export interface ProfileSummary {
    name: string
    display_name?: string
    title?: string
    default?: boolean
    active?: boolean
    running?: boolean
  }

  export const host: {
    state: {
      activeSessionId: ReadableAtom<string | null>
      connectionId: ReadableAtom<string | null>
      focusedSessionOwner?: ReadableAtom<{ connectionId: string; profile: string } | null>
      cwd: ReadableAtom<string>
      gateway: ReadableAtom<string>
      model: ReadableAtom<string>
      profile: ReadableAtom<string>
      viewport: ReadableAtom<{ width: number; height: number; narrow: boolean }>
    }
    notify: (input: {
      message: string
      title?: string
      kind?: 'error' | 'warning' | 'info' | 'success'
      detail?: string
    }) => string
    notifyError: (error: unknown, title?: string) => string
    navigate: (path: string) => void
    onEvent: (type: string, listener: GatewayEventListener) => () => void
    connections?: () => Promise<DesktopRegistryConnection[]>
    agents?: () => Promise<DesktopAgentRoster>
    profileRoutes?: () => Promise<PluginProfileRoute[]>
    requestProfile: <T = unknown>(
      route: PluginProfileRoute | string,
      method: string,
      params?: Record<string, unknown>,
      timeoutMs?: number,
      options?: PluginProfileRequestOptions
    ) => Promise<T>
    retainProfileSocket?: (
      route: PluginProfileRoute | string,
      options?: PluginProfileRequestOptions
    ) => Promise<() => void> | (() => void)
    request: <T = unknown>(method: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<T>
    profiles: {
      list: (scope?: unknown) => Promise<{ profiles: ProfileSummary[]; active?: string }>
    }
    pluginDecisions?: ReadableAtom<Record<string, boolean>>
  }

  // Hooks & utilities
  export function usePortalShell(): boolean
  export function usePluginI18n(pluginId: string): PluginTranslate
  export function cn(...classes: Array<string | false | null | undefined>): string
  export function profileColor(name: string | null | undefined): string | null
  export function profileColorSoft(color: string, percent?: number): string
  export function reasoningEffortLabel(effort: string): string
  export function compactNumber(value: number): string
  export function randomUuid(): string

  export interface ModelOptionProvider {
    slug: string
    name: string
    aliases?: string[]
    auth_type?: string
    authenticated?: boolean
    configured?: boolean
    models?: Array<string | { id: string; label?: string }>
    capabilities?: Record<string, { reasoning_efforts?: string[]; daybreak?: boolean; service_tiers?: string[] }>
  }

  export interface ModelOptionsResult {
    providers: ModelOptionProvider[]
  }

  export function catalogProviderMatches(
    provider: Partial<Pick<ModelOptionProvider, 'aliases' | 'name'>> & Pick<ModelOptionProvider, 'slug'>,
    currentProvider: string
  ): boolean

  export const REASONING_EFFORTS: readonly string[]
  export const REASONING_EFFORT_VALUES: readonly string[]
  export const DEFAULT_REASONING_EFFORT: string

  // ModelCatalogMenu & Menu primitives
  export interface ModelChoice {
    effort: string
    effortPending?: boolean
    effortWire?: string
    fast: boolean
    serviceTier?: string
    model: string
    provider: string
  }

  export interface ModelMenuController {
    allowSpeed?: boolean
    applyPreset: (
      preset: { effort?: string; fast?: boolean; serviceTier?: string },
      row: { model: string; provider: string },
      pickToken?: number
    ) => void
    beginSelect?: () => number
    current: ModelChoice
    presetFor: (provider: string, model: string) => { effort?: string; fast?: boolean; serviceTier?: string }
    select: (model: string, provider: string, pickToken?: number) => Promise<boolean | void> | void
    setOptions: (
      patch: { effort?: string; fast?: boolean; serviceTier?: string },
      row: { isActive: boolean; model: string; provider: string }
    ) => void
  }

  export const ModelMenuCloseContext: Context<() => void>

  export function ModelCatalogMenu(props: {
    controller: ModelMenuController
    footer?: ReactNode
    header?: ReactNode
    includeMoa?: boolean
    ownerConnectionId?: string
    profile?: string
    request?: <T>(method: string, params?: Record<string, unknown>) => Promise<T>
    sessionId?: string | null
  }): ReactElement

  export function DropdownMenu(props: {
    open?: boolean
    onOpenChange?: (open: boolean) => void
    children: ReactNode
  }): ReactElement
  export function DropdownMenuTrigger(props: { asChild?: boolean; children: ReactNode }): ReactElement
  export function DropdownMenuContent(props: {
    align?: 'start' | 'center' | 'end'
    side?: 'top' | 'right' | 'bottom' | 'left'
    sideOffset?: number
    className?: string
    children: ReactNode
  }): ReactElement

  // Identity & Status
  export function ConnectionGlyph(props: {
    className?: string
    connection: { kind: DesktopConnectionKind }
  }): ReactElement

  export function AgentOrb(props: {
    profile?: string | null
    color?: string | null
    connectionId?: string | null
    size?: number
    className?: string
  }): ReactElement

  export function AgentMark(props: {
    fallback: ReactNode
    profile: string
    size?: number
    connectionId?: string | null
  }): ReactElement

  export type StatusTone = 'good' | 'muted' | 'warn' | 'bad'
  export function StatusDot(props: { tone: StatusTone; className?: string }): ReactElement

  // Panel layout primitives
  export function PanelHeader(props: {
    actions?: ReactNode
    subtitle?: ReactNode
    title: ReactNode
    simplifiedTitle?: ReactNode
    hideInClassic?: boolean
    meta?: ReactNode
  }): ReactElement | null
  export function PanelBody(props: { children: ReactNode; className?: string }): ReactElement
  export function PanelList(props: {
    children: ReactNode
    className?: string
    onSearchChange?: (value: string) => void
    searchLabel?: string
    searchPlaceholder?: string
    searchHints?: string[]
    searchValue?: string
  }): ReactElement
  export interface PanelMenuItem {
    disabled?: boolean
    icon?: string
    label: string
    onSelect: () => void
    tone?: 'danger' | 'default'
  }
  export function PanelListRow(props: {
    active: boolean
    dotClassName?: string
    icon?: string
    lead?: ReactNode
    menu?: ReactNode
    menuItems?: PanelMenuItem[]
    menuLabel?: string
    meta?: ReactNode
    onSelect: () => void
    rowKey?: string
    title: ReactNode
  }): ReactElement
  export function PanelDetail(props: { children: ReactNode; className?: string }): ReactElement
  export function PanelSectionLabel(props: { children: ReactNode; className?: string }): ReactElement
  export type PanelPillTone = 'bad' | 'good' | 'muted' | 'warn'
  export function PanelPill(props: { children: ReactNode; tone?: PanelPillTone }): ReactElement
  export function PanelRowMenu(props: { items: PanelMenuItem[]; label?: string }): ReactElement | null
  export function PanelEmpty(props: {
    action?: ReactNode
    description?: ReactNode
    icon?: string
    title?: ReactNode
  }): ReactElement

  // Settings rows
  export function ListRow(props: {
    title: ReactNode
    description?: ReactNode
    hint?: ReactNode
    action?: ReactNode
    below?: ReactNode
    id?: string
    wide?: boolean
    className?: string
  }): ReactElement
  export function ToggleRow(props: {
    checked: boolean
    onChange: (checked: boolean) => void
    label: string
    description?: ReactNode
    hint?: ReactNode
    below?: ReactNode
    info?: ReactNode
    disabled?: boolean
    id?: string
    wide?: boolean
  }): ReactElement
  export function DisclosureCaret(props: { open: boolean; className?: string }): ReactElement

  // UI Kit Controls
  export function Button(
    props: ComponentProps<'button'> & {
      variant?: 'default' | 'destructive' | 'destructiveOutline' | 'outline' | 'secondary' | 'chip' | 'ghost' | 'link' | 'text' | 'textStrong'
      size?: 'default' | 'xs' | 'sm' | 'lg' | 'inline' | 'micro' | 'icon' | 'icon-xs' | 'icon-compact' | 'icon-sm'
      asChild?: boolean
    }
  ): ReactElement

  export interface SegmentedControlOption<T extends string> {
    id: T
    label: ReactNode
    icon?: ComponentType<{ className?: string }>
  }
  export function SegmentedControl<T extends string>(props: {
    options: readonly SegmentedControlOption<T>[]
    value: T
    onChange: (id: T) => void
    className?: string
    disabled?: boolean
    sizing?: 'equal' | 'content'
  }): ReactElement

  export function Tabs(props: {
    value?: string
    defaultValue?: string
    onValueChange?: (value: string) => void
    className?: string
    children: ReactNode
  }): ReactElement
  export function TabsList(props: { className?: string; children: ReactNode }): ReactElement
  export function TabsTrigger(props: {
    value: string
    className?: string
    disabled?: boolean
    children: ReactNode
  }): ReactElement

  export function SearchField(props: {
    placeholder: string
    value: string
    onChange: (value: string) => void
    hints?: string[]
    containerClassName?: string
    inputClassName?: string
    loading?: boolean
    onClear?: () => void
    variant?: 'underline' | 'box'
    'aria-label'?: string
    escapeClears?: boolean
  }): ReactElement

  export function Select(props: {
    value?: string
    defaultValue?: string
    onValueChange?: (value: string) => void
    disabled?: boolean
    children: ReactNode
  }): ReactElement
  export function SelectTrigger(props: { className?: string; size?: 'default' | 'sm'; children: ReactNode }): ReactElement
  export function SelectValue(props: { placeholder?: string }): ReactElement
  export function SelectContent(props: { className?: string; children: ReactNode }): ReactElement
  export function SelectItem(props: { value: string; disabled?: boolean; className?: string; children: ReactNode }): ReactElement

  export function Input(props: ComponentProps<'input'>): ReactElement
  export function Textarea(props: ComponentProps<'textarea'>): ReactElement
  export function Checkbox(props: {
    checked?: boolean | 'indeterminate'
    onCheckedChange?: (checked: boolean | 'indeterminate') => void
    disabled?: boolean
    id?: string
    className?: string
    'aria-label'?: string
  }): ReactElement
  export function Switch(props: {
    checked?: boolean
    onCheckedChange?: (checked: boolean) => void
    disabled?: boolean
    className?: string
    'aria-label'?: string
  }): ReactElement

  export function Badge(props: {
    variant?: 'default' | 'muted' | 'success' | 'warn' | 'destructive' | 'outline' | 'solid'
    size?: 'default' | 'xs' | 'overlay'
    className?: string
    children: ReactNode
  }): ReactElement

  export function Dialog(props: { open?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode }): ReactElement
  export function DialogTrigger(props: { asChild?: boolean; children: ReactNode }): ReactElement
  export function DialogContent(props: {
    className?: string
    bodyClassName?: string
    showCloseButton?: boolean
    fitContent?: boolean
    banner?: ReactNode
    bannerTone?: 'error' | 'warn' | 'info'
    children: ReactNode
  }): ReactElement
  export function DialogHeader(props: { className?: string; children: ReactNode }): ReactElement
  export function DialogTitle(props: { className?: string; children: ReactNode }): ReactElement
  export function DialogDescription(props: { className?: string; children: ReactNode }): ReactElement
  export function DialogFooter(props: { className?: string; children: ReactNode }): ReactElement

  export function ConfirmDialog(props: {
    open: boolean
    onClose: () => void
    onConfirm: () => Promise<void> | void
    title: ReactNode
    description?: ReactNode
    children?: ReactNode
    confirmLabel?: string
    busyLabel?: string
    doneLabel?: string
    cancelLabel?: string
    destructive?: boolean
    dismissOnConfirm?: boolean
  }): ReactElement

  export function Tip(props: {
    label: ReactNode
    children: ReactNode
    side?: 'top' | 'right' | 'bottom' | 'left'
    disabled?: boolean
    delayDuration?: number
  }): ReactElement

  export function ScrollArea(props: { className?: string; children: ReactNode }): ReactElement
  export function Separator(props: { orientation?: 'horizontal' | 'vertical'; className?: string }): ReactElement
  export function Loader(props: { label?: string; type?: string; className?: string }): ReactElement
  export function EmptyState(props: {
    title?: ReactNode
    description?: ReactNode
    action?: ReactNode
    className?: string
  }): ReactElement
  export function ErrorState(props: {
    title: ReactNode
    description?: ReactNode
    icon?: ReactNode
    className?: string
    children?: ReactNode
  }): ReactElement
  export function CopyButton(props: {
    text: string | (() => Promise<string> | string)
    appearance?: 'button' | 'icon' | 'inline' | 'menu-item'
    buttonSize?: 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs'
    buttonVariant?: 'ghost' | 'outline' | 'secondary'
    label?: string
    showLabel?: boolean
    className?: string
  }): ReactElement
  export function Codicon(props: {
    name: string
    size?: number | string
    spinning?: boolean
    className?: string
  }): ReactElement

  export const icons: Record<string, ComponentType<{ className?: string }>>
}
