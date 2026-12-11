// src-desktop/index.tsx
import {
  atom,
  Button as Button9,
  Codicon as Codicon9,
  host as host4,
  ListRow as ListRow5,
  PALETTE_AREA,
  queryClient,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA
} from "@hermes/plugin-sdk";

// src-desktop/components/MatrixWorkspace.tsx
import {
  Badge as Badge8,
  Button as Button8,
  Codicon as Codicon8,
  ConfirmDialog as ConfirmDialog2,
  CopyButton as CopyButton2,
  Dialog as Dialog5,
  DialogContent as DialogContent5,
  DialogDescription as DialogDescription5,
  DialogFooter as DialogFooter5,
  DialogHeader as DialogHeader5,
  DialogTitle as DialogTitle5,
  ErrorState,
  host as host3,
  Input as Input5,
  ListRow as ListRow4,
  PanelBody,
  PanelDetail,
  PanelEmpty,
  PanelHeader,
  PanelList,
  PanelListRow,
  PanelPill,
  PanelSectionLabel,
  SegmentedControl as SegmentedControl3,
  Select as Select5,
  SelectContent as SelectContent5,
  SelectItem as SelectItem5,
  SelectTrigger as SelectTrigger5,
  SelectValue as SelectValue5,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  ToggleRow as ToggleRow4,
  usePluginI18n as usePluginI18n2,
  useQuery,
  useQueryClient,
  useValue
} from "@hermes/plugin-sdk";
import { useEffect as useEffect2, useMemo as useMemo3, useRef as useRef2, useState as useState8 } from "react";

// src-desktop/pack-utils.ts
var AUX_CATEGORIES = [
  {
    id: "core",
    label: "Core Turn Operations",
    slots: ["vision", "compression", "approval", "title_generation", "background_review"]
  },
  {
    id: "code",
    label: "Code & Quality",
    slots: ["review", "curator", "mcp"]
  },
  {
    id: "agents",
    label: "Multi-Agent & Kanban",
    slots: ["triage_specifier", "kanban_decomposer", "profile_describer", "goal_judge", "group_router"]
  },
  {
    id: "voice",
    label: "Voice & Monitoring",
    slots: ["voice_chat", "tts_audio_tags", "memory_query_rewrite", "monitor", "moa_reference", "moa_aggregator"]
  }
];
var BUILTIN_AUX_SLOTS = AUX_CATEGORIES.flatMap((c) => c.slots);
var AUX_GLOBAL_KEYS = /* @__PURE__ */ new Set(["transient_retries", "free_only", "openrouter_model", "stream_only_base_urls"]);
var RETIRED_AUX_SLOTS = /* @__PURE__ */ new Set(["web_extract", "session_search", "skills_hub"]);
var AUX_SLOT_LABELS = {
  vision: { label: "Vision", description: "Image and screenshot analysis fallback model" },
  compression: { label: "Context Compression", description: "Summarizes long conversations before context limit" },
  approval: { label: "Command Approval", description: "Assesses shell/tool risk when smart approval is active" },
  title_generation: { label: "Title Generation", description: "Generates concise session titles after first turns" },
  background_review: { label: "Background Review", description: "Async post-turn quality & memory review" },
  review: { label: "Code / Output Review", description: "Async reviewer subagent model and API mode" },
  curator: { label: "Skill Curator", description: "Extracts and refines reusable skills from transcripts" },
  mcp: { label: "MCP Tool Helper", description: "Auxiliary model for MCP schema/output processing" },
  triage_specifier: { label: "Triage Specifier", description: "Structures incoming issues and task specs" },
  kanban_decomposer: { label: "Kanban Decomposer", description: "Breaks board tasks into actionable subtasks" },
  profile_describer: { label: "Profile Describer", description: "Summarizes agent capabilities for routing" },
  goal_judge: { label: "Goal Judge", description: "Evaluates task completion criteria" },
  group_router: { label: "Group Router", description: "Routes multi-agent group chat turns" },
  voice_chat: { label: "Voice Chat", description: "Low-latency conversational voice turn model" },
  tts_audio_tags: { label: "TTS Audio Tags", description: "Adds expressive speech tags for TTS synthesis" },
  memory_query_rewrite: { label: "Memory Query Rewrite", description: "Expands memory search queries" },
  monitor: { label: "Session Monitor", description: "Checks background loop health and stall states" },
  moa_reference: { label: "MoA Reference Default", description: "Fallback reference timeout & base settings for MoA" },
  moa_aggregator: { label: "MoA Aggregator Default", description: "Fallback aggregator base settings for MoA" }
};
var SIDE_JOB_SLOTS = [
  "title_generation",
  "approval",
  "memory_query_rewrite",
  "group_router",
  "monitor"
];
var EFFORT_LADDER = [
  "",
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra"
];
var SECRET_KEYS = /* @__PURE__ */ new Set([
  "api_key",
  "token",
  "bearer_token",
  "secret",
  "secret_key",
  "password",
  "client_secret",
  "private_key",
  "access_token",
  "refresh_token",
  "auth_token"
]);
var ALLOWED_PROVIDER_STUB_KEYS = /* @__PURE__ */ new Set([
  "api",
  "base_url",
  "api_mode",
  "models",
  "discover_models",
  "key_env",
  "headers",
  "tls",
  "verify_ssl"
]);
var ENV_VAR_TEMPLATE_RE = /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/;
var PACK_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
var ROUTE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
var SLOT_KEY_RE = /^[a-zA-Z0-9_]+$/;
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}
function stripSecrets(input) {
  if (Array.isArray(input)) {
    return input.map((item) => stripSecrets(item));
  }
  if (!isPlainObject(input)) {
    return input;
  }
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    const lower = k.toLowerCase();
    if (SECRET_KEYS.has(lower)) {
      if (typeof v === "string" && ENV_VAR_TEMPLATE_RE.test(v.trim())) {
        out[k] = v.trim();
      } else {
        out[k] = "";
      }
      continue;
    }
    if (lower === "headers" && isPlainObject(v)) {
      const cleanHeaders = {};
      for (const [hk, hv] of Object.entries(v)) {
        const hkLower = hk.toLowerCase();
        if (hkLower.includes("auth") || hkLower.includes("key") || hkLower.includes("token") || hkLower.includes("secret")) {
          cleanHeaders[hk] = typeof hv === "string" && ENV_VAR_TEMPLATE_RE.test(hv.trim()) ? hv.trim() : "";
        } else {
          cleanHeaders[hk] = hv;
        }
      }
      out[k] = cleanHeaders;
      continue;
    }
    out[k] = stripSecrets(v);
  }
  return out;
}
function allowedEffortsForModel(provider, model) {
  const p = provider.trim().toLowerCase();
  const m = model.trim().toLowerCase();
  const bareModel = m.includes("/") ? m.slice(m.lastIndexOf("/") + 1) : m;
  if (p === "google-ai-ultra" || p === "gemini" || p === "vertex" || m.startsWith("google/gemini-4") || bareModel.startsWith("gemini-4")) {
    if (bareModel.startsWith("gemini-4-hydrogen") || bareModel.startsWith("gemini-4-neon")) {
      return ["", "low", "medium", "high", "xhigh"];
    }
    if (bareModel.startsWith("gemini-4-carbon") || bareModel.startsWith("gemini-4-argon")) {
      return ["", "low", "medium", "high"];
    }
    if (bareModel.startsWith("gemini-4")) {
      return ["", "low", "medium", "high"];
    }
  }
  if (p === "openai-codex" || bareModel.startsWith("gpt-")) {
    if (bareModel.startsWith("gpt-6-astra") || bareModel.startsWith("gpt-6.2-") || bareModel.startsWith("gpt-6.1-sol")) {
      return ["", "low", "medium", "high", "xhigh", "max"];
    }
    if (bareModel.startsWith("gpt-5.6") || bareModel.startsWith("gpt-6-sol") || bareModel.startsWith("gpt-6-luna") || bareModel.startsWith("gpt-daybreak-blue")) {
      return ["", "none", "low", "medium", "high", "xhigh", "max"];
    }
    if (p === "openai-codex") {
      return ["", "none", "low", "medium", "high", "xhigh"];
    }
  }
  return EFFORT_LADDER;
}
function clampThinkingEffort(provider, model, effort) {
  const raw = effort === false ? "none" : typeof effort === "string" ? effort.trim().toLowerCase() : "";
  if (!raw) return "";
  const allowed = allowedEffortsForModel(provider, model);
  if (allowed.includes(raw)) {
    return raw;
  }
  const ladderIdx = EFFORT_LADDER.indexOf(raw);
  const nonEmptyAllowed = allowed.filter((x) => x !== "");
  if (nonEmptyAllowed.length === 0) return "";
  const enabledAllowed = raw !== "none" ? nonEmptyAllowed.filter((x) => x !== "none") : nonEmptyAllowed;
  const pool = enabledAllowed.length > 0 ? enabledAllowed : nonEmptyAllowed;
  if (ladderIdx < 0) return pool[0];
  let best = pool[0];
  let bestDist = Infinity;
  for (const candidate of pool) {
    const dist = Math.abs(EFFORT_LADDER.indexOf(candidate) - ladderIdx);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}
function validateThinkingEffort(provider, model, effort, path) {
  if (effort === void 0 || effort === null || effort === "" || effort === false) {
    return [];
  }
  const raw = String(effort).trim().toLowerCase();
  if (!EFFORT_LADDER.includes(raw)) {
    return [
      {
        severity: "error",
        path,
        code: "invalid_reasoning_effort",
        message: `Unsupported reasoning_effort "${raw}".`
      }
    ];
  }
  const allowed = allowedEffortsForModel(provider, model);
  if (!allowed.includes(raw)) {
    const suggested = clampThinkingEffort(provider, model, raw);
    return [
      {
        severity: "warning",
        path,
        code: "thinking_bounds",
        message: `Model "${model || provider}" clamps reasoning_effort="${raw}" to "${suggested}" at request time (allowed: ${allowed.filter(Boolean).join(", ")}).`,
        suggested_effort: suggested
      }
    ];
  }
  return [];
}
function defaultScope() {
  return {
    auxiliary: true,
    delegation: true,
    moa: true,
    model: false,
    fallback_providers: false,
    providers: false
  };
}
function defaultMergeMode() {
  return {
    auxiliary: "patch",
    delegation: "replace",
    moa: "replace",
    model: "patch",
    fallback_providers: "replace",
    providers: "patch"
  };
}
function defaultAuxSlot(slotKey) {
  if (slotKey === "review") {
    return { provider: "auto", model: "", base_url: "", api_key: "", api_mode: "" };
  }
  const base = {
    provider: "auto",
    model: "",
    base_url: "",
    api_key: "",
    timeout: slotKey === "title_generation" ? 30 : 120,
    extra_body: {}
  };
  if (slotKey === "vision") base.download_timeout = 30;
  if (slotKey === "compression") base.no_progress_timeout = null;
  if (slotKey === "title_generation") {
    base.enabled = true;
    base.model_upgrade_enabled = true;
    base.prefer_fast_model = false;
    base.language = "";
  }
  if (slotKey === "background_review") {
    base.enabled = true;
  }
  if (slotKey !== "memory_query_rewrite" && slotKey !== "moa_reference" && slotKey !== "moa_aggregator") {
    base.reasoning_effort = "";
  }
  return base;
}
function resetAuxSlotToAuto(slotKey, current) {
  const next = deepClone(current);
  next.provider = "auto";
  next.model = "";
  next.base_url = "";
  next.api_key = "";
  if (slotKey === "moa_reference" || slotKey === "moa_aggregator") {
    delete next.reasoning_effort;
  } else if ("reasoning_effort" in next) {
    next.reasoning_effort = "";
  }
  return next;
}
function normalizeAuxiliary(raw) {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {};
  const retriesRaw = src.transient_retries;
  const retries = typeof retriesRaw === "number" && Number.isFinite(retriesRaw) ? Math.max(0, Math.min(6, Math.trunc(retriesRaw))) : 2;
  const out = {
    transient_retries: retries,
    free_only: Boolean(src.free_only ?? false),
    openrouter_model: typeof src.openrouter_model === "string" ? src.openrouter_model : "",
    stream_only_base_urls: Array.isArray(src.stream_only_base_urls) ? src.stream_only_base_urls.filter((x) => typeof x === "string") : []
  };
  for (const slot of BUILTIN_AUX_SLOTS) {
    const rawSlot = isPlainObject(src[slot]) ? src[slot] : {};
    const merged = { ...defaultAuxSlot(slot), ...rawSlot };
    if (!merged.provider || String(merged.provider).trim() === "") {
      merged.provider = "auto";
    }
    if (merged.provider === "auto") {
      merged.model = "";
    }
    if (merged.reasoning_effort === false) {
      merged.reasoning_effort = "none";
    }
    if (slot === "moa_reference" || slot === "moa_aggregator") {
      delete merged.reasoning_effort;
    }
    out[slot] = merged;
  }
  for (const [key, val] of Object.entries(src)) {
    if (AUX_GLOBAL_KEYS.has(key) || RETIRED_AUX_SLOTS.has(key) || BUILTIN_AUX_SLOTS.includes(key)) {
      continue;
    }
    if (SLOT_KEY_RE.test(key) && isPlainObject(val)) {
      const merged = { ...defaultAuxSlot(key), ...val };
      if (!merged.provider) merged.provider = "auto";
      if (merged.reasoning_effort === false) merged.reasoning_effort = "none";
      out[key] = merged;
    }
  }
  return out;
}
function getAuxPluginSlots(aux) {
  return Object.keys(aux).filter(
    (k) => !AUX_GLOBAL_KEYS.has(k) && !RETIRED_AUX_SLOTS.has(k) && !BUILTIN_AUX_SLOTS.includes(k) && isPlainObject(aux[k])
  );
}
function normalizeModelMapOption(raw) {
  if (!isPlainObject(raw)) return null;
  const opt = deepClone(stripSecrets(raw));
  const name = typeof opt.name === "string" ? opt.name.trim() : "";
  const model = typeof opt.model === "string" ? opt.model.trim() : "";
  let provider = typeof opt.provider === "string" ? opt.provider.trim() : "";
  const daybreak = Boolean(opt.daybreak);
  if (daybreak) {
    provider = "openai-codex";
  }
  const normalized = {
    ...opt,
    name,
    description: typeof opt.description === "string" ? opt.description : "",
    provider,
    model,
    base_url: typeof opt.base_url === "string" ? opt.base_url : "",
    api_mode: typeof opt.api_mode === "string" ? opt.api_mode : "",
    reasoning_effort: opt.reasoning_effort === false ? "none" : typeof opt.reasoning_effort === "string" ? opt.reasoning_effort : "",
    service_tier: typeof opt.service_tier === "string" ? opt.service_tier : "",
    daybreak
  };
  if (Array.isArray(opt.fallback_providers)) {
    normalized.fallback_providers = opt.fallback_providers.filter(isPlainObject).map((fb) => ({
      provider: typeof fb.provider === "string" ? fb.provider : "",
      model: typeof fb.model === "string" ? fb.model : "",
      base_url: typeof fb.base_url === "string" ? fb.base_url : "",
      reasoning_effort: typeof fb.reasoning_effort === "string" ? fb.reasoning_effort : ""
    }));
  }
  return normalized;
}
function normalizeDelegation(raw) {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {};
  const rawBackends = isPlainObject(src.backends) ? src.backends : {};
  const rawModelMap = isPlainObject(rawBackends.model_map) ? rawBackends.model_map : {};
  const rawProfileRoutes = isPlainObject(rawBackends.profile_routes) ? rawBackends.profile_routes : {};
  const options = Array.isArray(rawModelMap.options) ? rawModelMap.options.map(normalizeModelMapOption).filter((x) => x !== null) : [];
  const presets = [];
  if (Array.isArray(rawModelMap.presets)) {
    for (const p of rawModelMap.presets) {
      if (!isPlainObject(p)) continue;
      const pName = typeof p.name === "string" ? p.name.trim() : "";
      if (!pName) continue;
      const pOptions = Array.isArray(p.options) ? p.options.map(normalizeModelMapOption).filter((x) => x !== null) : [];
      presets.push({
        name: pName,
        default: typeof p.default === "string" ? p.default : "",
        options: pOptions
      });
    }
  } else if (isPlainObject(rawModelMap.presets)) {
    for (const [pName, pVal] of Object.entries(rawModelMap.presets)) {
      if (!isPlainObject(pVal)) continue;
      const pOptions = Array.isArray(pVal.options) ? pVal.options.map(normalizeModelMapOption).filter((x) => x !== null) : [];
      presets.push({
        name: pName,
        default: typeof pVal.default === "string" ? pVal.default : "",
        options: pOptions
      });
    }
  }
  const profiles = Array.isArray(rawProfileRoutes.profiles) ? rawProfileRoutes.profiles.filter(isPlainObject).map((pr) => ({
    name: typeof pr.name === "string" ? pr.name.trim() : "",
    description: typeof pr.description === "string" ? pr.description : ""
  })).filter((pr) => pr.name !== "") : [];
  let provider = typeof src.provider === "string" ? src.provider.trim() : "";
  if (provider === "auto") provider = "";
  const out = {
    backend: typeof src.backend === "string" && src.backend.trim() ? src.backend.trim() : "default",
    model: typeof src.model === "string" ? src.model : "",
    provider,
    base_url: typeof src.base_url === "string" ? src.base_url : "",
    api_mode: typeof src.api_mode === "string" ? src.api_mode : "",
    reasoning_effort: src.reasoning_effort === false ? "none" : typeof src.reasoning_effort === "string" ? src.reasoning_effort : "",
    fallback_providers: Array.isArray(src.fallback_providers) ? stripSecrets(src.fallback_providers) : null,
    max_concurrent_children: typeof src.max_concurrent_children === "number" ? src.max_concurrent_children : void 0,
    max_iterations: typeof src.max_iterations === "number" ? src.max_iterations : void 0,
    max_spawn_depth: typeof src.max_spawn_depth === "number" ? src.max_spawn_depth : void 0,
    child_timeout_seconds: typeof src.child_timeout_seconds === "number" ? src.child_timeout_seconds : void 0,
    max_summary_chars: typeof src.max_summary_chars === "number" ? src.max_summary_chars : void 0,
    inherit_mcp_toolsets: typeof src.inherit_mcp_toolsets === "boolean" ? src.inherit_mcp_toolsets : void 0,
    backends: {
      ...deepClone(rawBackends),
      model_map: {
        default: typeof rawModelMap.default === "string" ? rawModelMap.default : "",
        active_preset: typeof rawModelMap.active_preset === "string" ? rawModelMap.active_preset : "",
        options,
        presets
      },
      profile_routes: {
        default: typeof rawProfileRoutes.default === "string" ? rawProfileRoutes.default : "",
        profiles
      }
    }
  };
  return out;
}
function normalizeMoaFanout(raw) {
  if (typeof raw === "string") {
    const v = raw.trim();
    if (v === "user_turn" || v === "per_iteration") return v;
    const m = /^every_n:(\d+)$/.exec(v);
    if (m) {
      const n = Number(m[1]);
      if (n <= 1) return "per_iteration";
      return `every_n:${n}`;
    }
    return "user_turn";
  }
  if (isPlainObject(raw)) {
    const mode = typeof raw.mode === "string" ? raw.mode.trim() : "user_turn";
    if (mode === "per_iteration") return "per_iteration";
    if (mode === "every_n") {
      const n = typeof raw.n === "number" ? Math.trunc(raw.n) : 2;
      return n <= 1 ? "per_iteration" : `every_n:${n}`;
    }
  }
  return "user_turn";
}
function defaultMoaPreset() {
  return {
    enabled: true,
    reference_models: [{ provider: "openai-codex", model: "gpt-6.1-sol", reasoning_effort: "high", enabled: true }],
    aggregator: { provider: "google-ai-ultra", model: "gemini-4-carbon", reasoning_effort: "high" },
    reference_temperature: null,
    aggregator_temperature: null,
    reference_timeout: null,
    degraded_reference_policy: "loud",
    fanout: "user_turn"
  };
}
function normalizeMoa(raw) {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {};
  const presets = {};
  if (isPlainObject(src.presets)) {
    for (const [k, v] of Object.entries(src.presets)) {
      if (!isPlainObject(v)) continue;
      const refs = Array.isArray(v.reference_models) ? v.reference_models.filter(isPlainObject).map((r) => ({
        provider: typeof r.provider === "string" ? r.provider.trim() : "",
        model: typeof r.model === "string" ? r.model.trim() : "",
        reasoning_effort: r.reasoning_effort === false ? "none" : typeof r.reasoning_effort === "string" ? r.reasoning_effort : "",
        enabled: r.enabled !== false
      })) : [];
      const rawAgg = isPlainObject(v.aggregator) ? v.aggregator : {};
      presets[k] = {
        enabled: v.enabled !== false,
        reference_models: refs,
        aggregator: {
          provider: typeof rawAgg.provider === "string" ? rawAgg.provider.trim() : "",
          model: typeof rawAgg.model === "string" ? rawAgg.model.trim() : "",
          reasoning_effort: rawAgg.reasoning_effort === false ? "none" : typeof rawAgg.reasoning_effort === "string" ? rawAgg.reasoning_effort : ""
        },
        reference_temperature: typeof v.reference_temperature === "number" && Number.isFinite(v.reference_temperature) ? v.reference_temperature : null,
        aggregator_temperature: typeof v.aggregator_temperature === "number" && Number.isFinite(v.aggregator_temperature) ? v.aggregator_temperature : null,
        reference_timeout: typeof v.reference_timeout === "number" && Number.isFinite(v.reference_timeout) && v.reference_timeout > 0 ? v.reference_timeout : null,
        degraded_reference_policy: v.degraded_reference_policy === "silent" ? "silent" : "loud",
        fanout: normalizeMoaFanout(v.fanout)
      };
    }
  }
  if (Object.keys(presets).length === 0) {
    const refs = Array.isArray(src.reference_models) ? src.reference_models.filter(isPlainObject).map((r) => ({
      provider: typeof r.provider === "string" ? r.provider.trim() : "",
      model: typeof r.model === "string" ? r.model.trim() : "",
      reasoning_effort: typeof r.reasoning_effort === "string" ? r.reasoning_effort : "",
      enabled: r.enabled !== false
    })) : defaultMoaPreset().reference_models;
    const rawAgg = isPlainObject(src.aggregator) ? src.aggregator : {};
    presets.default = {
      enabled: src.enabled !== false,
      reference_models: refs,
      aggregator: {
        provider: typeof rawAgg.provider === "string" && rawAgg.provider ? rawAgg.provider : "google-ai-ultra",
        model: typeof rawAgg.model === "string" && rawAgg.model ? rawAgg.model : "gemini-4-carbon",
        reasoning_effort: typeof rawAgg.reasoning_effort === "string" ? rawAgg.reasoning_effort : "high"
      },
      reference_temperature: typeof src.reference_temperature === "number" ? src.reference_temperature : null,
      aggregator_temperature: typeof src.aggregator_temperature === "number" ? src.aggregator_temperature : null,
      reference_timeout: typeof src.reference_timeout === "number" ? src.reference_timeout : null,
      degraded_reference_policy: src.degraded_reference_policy === "silent" ? "silent" : "loud",
      fanout: normalizeMoaFanout(src.fanout)
    };
  }
  const presetNames = Object.keys(presets);
  const defaultPreset = typeof src.default_preset === "string" && presetNames.includes(src.default_preset) ? src.default_preset : presetNames[0];
  const activePreset = typeof src.active_preset === "string" && presetNames.includes(src.active_preset) ? src.active_preset : "";
  let privacyFilter = "";
  if (src.privacy_filter === true || src.privacy_filter === "full") privacyFilter = "full";
  else if (src.privacy_filter === "display") privacyFilter = "display";
  return {
    default_preset: defaultPreset,
    active_preset: activePreset,
    privacy_filter: privacyFilter,
    ...typeof src.save_traces === "boolean" ? { save_traces: src.save_traces } : {},
    ...typeof src.trace_dir === "string" ? { trace_dir: src.trace_dir } : {},
    presets
  };
}
function sanitizeProviderStubs(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const [slug, val] of Object.entries(raw)) {
    if (!isPlainObject(val)) continue;
    const stub = {};
    for (const [k, v] of Object.entries(val)) {
      if (ALLOWED_PROVIDER_STUB_KEYS.has(k)) {
        stub[k] = stripSecrets(v);
      }
    }
    out[slug] = stub;
  }
  return out;
}
function normalizePack(raw) {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {};
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const rawScope = isPlainObject(src.scope) ? src.scope : {};
  const rawMerge = isPlainObject(src.merge_mode) ? src.merge_mode : {};
  const scope = {
    auxiliary: rawScope.auxiliary !== false,
    delegation: rawScope.delegation !== false,
    moa: rawScope.moa !== false,
    model: Boolean(rawScope.model ?? false),
    fallback_providers: Boolean(rawScope.fallback_providers ?? false),
    providers: Boolean(rawScope.providers ?? false)
  };
  const pickMerge = (k, fallback) => rawMerge[k] === "replace" || rawMerge[k] === "patch" ? rawMerge[k] : fallback;
  const merge_mode = {
    auxiliary: pickMerge("auxiliary", "patch"),
    delegation: pickMerge("delegation", "replace"),
    moa: pickMerge("moa", "replace"),
    model: pickMerge("model", "patch"),
    fallback_providers: pickMerge("fallback_providers", "replace"),
    providers: pickMerge("providers", "patch")
  };
  const rawName = typeof src.name === "string" && PACK_NAME_RE.test(src.name.trim()) ? src.name.trim() : "new-pack";
  const pack = {
    version: 1,
    name: rawName,
    title: typeof src.title === "string" && src.title.trim() ? src.title.trim() : rawName,
    description: typeof src.description === "string" ? src.description : "",
    created_at: typeof src.created_at === "string" && src.created_at ? src.created_at : now,
    updated_at: typeof src.updated_at === "string" && src.updated_at ? src.updated_at : now,
    source_hint: typeof src.source_hint === "string" ? src.source_hint : "",
    scope,
    merge_mode,
    auxiliary: normalizeAuxiliary(src.auxiliary),
    delegation: normalizeDelegation(src.delegation),
    moa: normalizeMoa(src.moa)
  };
  if (scope.model && isPlainObject(src.model)) {
    pack.model = stripSecrets(src.model);
  }
  if (scope.fallback_providers && Array.isArray(src.fallback_providers)) {
    pack.fallback_providers = stripSecrets(src.fallback_providers);
  }
  if (scope.providers && isPlainObject(src.providers)) {
    pack.providers = sanitizeProviderStubs(src.providers);
  }
  return pack;
}
function createBlankPack(name = "fleet-pack", title = "New Model Matrix Pack") {
  return normalizePack({
    version: 1,
    name,
    title,
    description: "Modular Auxiliary, Delegation model_map, and MoA routing bundle.",
    scope: defaultScope(),
    merge_mode: defaultMergeMode(),
    auxiliary: {},
    delegation: { backend: "default", backends: { model_map: { default: "", active_preset: "", options: [], presets: [] }, profile_routes: { default: "", profiles: [] } } },
    moa: {}
  });
}
function capturePackFromConfig(config, opts) {
  const scope = { ...defaultScope(), ...opts.scope };
  return normalizePack({
    version: 1,
    name: opts.name,
    title: opts.title || opts.name,
    description: opts.description || `Captured from ${opts.source_hint || "live agent"}`,
    source_hint: opts.source_hint || "",
    scope,
    merge_mode: defaultMergeMode(),
    auxiliary: config.auxiliary,
    delegation: config.delegation,
    moa: config.moa,
    model: scope.model ? config.model : void 0,
    fallback_providers: scope.fallback_providers ? config.fallback_providers : void 0,
    providers: scope.providers ? config.providers : void 0
  });
}
function summarizePack(pack) {
  const auxCount = Object.entries(pack.auxiliary).filter(([k, v]) => {
    if (AUX_GLOBAL_KEYS.has(k) || !isPlainObject(v)) return false;
    return v.provider && v.provider !== "auto";
  }).length;
  const routesCount = pack.delegation.backends?.model_map?.options?.length ?? 0;
  const moaCount = Object.keys(pack.moa.presets ?? {}).length;
  return {
    name: pack.name,
    title: pack.title,
    description: pack.description,
    updated_at: pack.updated_at,
    source_hint: pack.source_hint,
    scope: pack.scope,
    aux_configured_count: auxCount,
    routes_count: routesCount,
    moa_presets_count: moaCount
  };
}
function validatePack(pack) {
  const issues = [];
  if (!PACK_NAME_RE.test(pack.name) || pack.name.includes("..")) {
    issues.push({
      severity: "error",
      path: "name",
      code: "invalid_pack_name",
      message: 'Pack name must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$ without "..".'
    });
  }
  if (pack.scope.auxiliary) {
    if (typeof pack.auxiliary.transient_retries !== "number" || pack.auxiliary.transient_retries < 0 || pack.auxiliary.transient_retries > 6) {
      issues.push({
        severity: "error",
        path: "auxiliary.transient_retries",
        code: "invalid_transient_retries",
        message: "transient_retries must be an integer between 0 and 6."
      });
    }
    for (const [key, val] of Object.entries(pack.auxiliary)) {
      if (AUX_GLOBAL_KEYS.has(key) || !isPlainObject(val)) continue;
      const slot = val;
      if ((key === "moa_reference" || key === "moa_aggregator") && slot.reasoning_effort) {
        issues.push({
          severity: "error",
          path: `auxiliary.${key}.reasoning_effort`,
          code: "moa_slot_effort_forbidden",
          message: `auxiliary.${key} cannot set reasoning_effort; configure effort per MoA preset instead.`
        });
      }
      if (slot.provider && slot.provider !== "auto") {
        issues.push(
          ...validateThinkingEffort(slot.provider, slot.model || "", slot.reasoning_effort, `auxiliary.${key}.reasoning_effort`)
        );
      }
    }
  }
  if (pack.scope.delegation) {
    const mm = pack.delegation.backends?.model_map;
    if (mm) {
      if (mm.presets !== void 0 && !Array.isArray(mm.presets)) {
        issues.push({
          severity: "error",
          path: "delegation.backends.model_map.presets",
          code: "invalid_delegation_presets",
          message: "delegation.backends.model_map.presets must be a list."
        });
      }
      if (!Array.isArray(mm.options)) {
        issues.push({
          severity: "error",
          path: "delegation.backends.model_map.options",
          code: "invalid_delegation_options",
          message: "delegation.backends.model_map.options must be a list."
        });
      } else {
        const seen = /* @__PURE__ */ new Set();
        for (let i = 0; i < mm.options.length; i += 1) {
          const opt = mm.options[i];
          const p = `delegation.backends.model_map.options[${i}]`;
          if (!ROUTE_NAME_RE.test(opt.name)) {
            issues.push({ severity: "error", path: `${p}.name`, code: "invalid_route_name", message: `Invalid route name "${opt.name}".` });
          }
          if (seen.has(opt.name)) {
            issues.push({ severity: "error", path: `${p}.name`, code: "duplicate_route_name", message: `Duplicate route name "${opt.name}".` });
          }
          seen.add(opt.name);
          if (!opt.description.trim()) {
            issues.push({ severity: "error", path: `${p}.description`, code: "missing_route_description", message: `Route "${opt.name || i}" requires a description.` });
          }
          if (!opt.model.trim()) {
            issues.push({ severity: "error", path: `${p}.model`, code: "missing_route_model", message: `Route "${opt.name || i}" requires a model.` });
          }
          if (!opt.provider.trim() && !String(opt.base_url ?? "").trim()) {
            issues.push({ severity: "error", path: `${p}.provider`, code: "missing_route_provider", message: `Route "${opt.name || i}" requires a provider or base_url.` });
          }
          issues.push(...validateThinkingEffort(opt.provider, opt.model, opt.reasoning_effort, `${p}.reasoning_effort`));
        }
        if (mm.default && !seen.has(mm.default)) {
          issues.push({
            severity: "error",
            path: "delegation.backends.model_map.default",
            code: "unknown_default_route",
            message: `Default route "${mm.default}" does not match any route in options.`
          });
        }
      }
    }
  }
  if (pack.scope.moa) {
    if (!isPlainObject(pack.moa.presets)) {
      issues.push({
        severity: "error",
        path: "moa.presets",
        code: "invalid_moa_presets",
        message: "moa.presets must be a mapping/dict of preset objects."
      });
    } else {
      const presetNames = Object.keys(pack.moa.presets);
      if (presetNames.length === 0) {
        issues.push({ severity: "error", path: "moa.presets", code: "empty_moa_presets", message: "At least one MoA preset is required." });
      }
      if (!presetNames.includes(pack.moa.default_preset)) {
        issues.push({
          severity: "error",
          path: "moa.default_preset",
          code: "unknown_moa_default_preset",
          message: `default_preset "${pack.moa.default_preset}" does not exist in moa.presets.`
        });
      }
      for (const [pName, preset] of Object.entries(pack.moa.presets)) {
        const basePath = `moa.presets.${pName}`;
        if (!isPlainObject(preset)) {
          issues.push({ severity: "error", path: basePath, code: "invalid_moa_preset", message: `MoA preset "${pName}" must be an object.` });
          continue;
        }
        const fanout = preset.fanout ?? "user_turn";
        const validFanout = fanout === "user_turn" || fanout === "per_iteration" || /^every_n:\d+$/.test(fanout) && Number(fanout.slice(8)) >= 2;
        if (!validFanout) {
          issues.push({
            severity: "error",
            path: `${basePath}.fanout`,
            code: "invalid_moa_fanout",
            message: `Invalid fanout "${String(fanout)}" in "${pName}"; expected user_turn, per_iteration, or every_n:<N> (N >= 2).`
          });
        }
        if (!Array.isArray(preset.reference_models) || !preset.reference_models.length) {
          issues.push({ severity: "error", path: `${basePath}.reference_models`, code: "empty_moa_refs", message: `MoA preset "${pName}" needs at least 1 reference model.` });
        } else {
          preset.reference_models.forEach((ref, idx) => {
            if (!isPlainObject(ref)) {
              issues.push({ severity: "error", path: `${basePath}.reference_models[${idx}]`, code: "incomplete_moa_ref", message: `Reference model #${idx + 1} in "${pName}" must be an object.` });
              return;
            }
            if (String(ref.provider ?? "").trim().toLowerCase() === "moa") {
              issues.push({
                severity: "error",
                path: `${basePath}.reference_models[${idx}].provider`,
                code: "recursive_moa_forbidden",
                message: `Recursive MoA forbidden: reference model in "${pName}" cannot use provider "moa".`
              });
            }
            if (!String(ref.provider ?? "").trim() || !String(ref.model ?? "").trim()) {
              issues.push({
                severity: "error",
                path: `${basePath}.reference_models[${idx}]`,
                code: "incomplete_moa_ref",
                message: `Reference model #${idx + 1} in "${pName}" requires both provider and model.`
              });
            }
            issues.push(...validateThinkingEffort(ref.provider, ref.model, ref.reasoning_effort, `${basePath}.reference_models[${idx}].reasoning_effort`));
          });
        }
        if (!isPlainObject(preset.aggregator)) {
          issues.push({ severity: "error", path: `${basePath}.aggregator`, code: "incomplete_moa_aggregator", message: `Aggregator in "${pName}" must be an object.` });
        } else {
          if (String(preset.aggregator.provider ?? "").trim().toLowerCase() === "moa") {
            issues.push({
              severity: "error",
              path: `${basePath}.aggregator.provider`,
              code: "recursive_moa_forbidden",
              message: `Recursive MoA forbidden: aggregator in "${pName}" cannot use provider "moa".`
            });
          }
          if (!String(preset.aggregator.provider ?? "").trim() || !String(preset.aggregator.model ?? "").trim()) {
            issues.push({
              severity: "error",
              path: `${basePath}.aggregator`,
              code: "incomplete_moa_aggregator",
              message: `Aggregator in "${pName}" requires both provider and model.`
            });
          }
          issues.push(...validateThinkingEffort(preset.aggregator.provider, preset.aggregator.model, preset.aggregator.reasoning_effort, `${basePath}.aggregator.reasoning_effort`));
        }
      }
    }
  }
  return issues;
}
function buildFlattenedMoaFields(moa) {
  const def = moa.presets[moa.default_preset] ?? Object.values(moa.presets)[0];
  if (!def) return {};
  return {
    enabled: def.enabled,
    reference_models: deepClone(def.reference_models),
    aggregator: deepClone(def.aggregator),
    reference_temperature: def.reference_temperature ?? null,
    aggregator_temperature: def.aggregator_temperature ?? null,
    reference_timeout: def.reference_timeout ?? null,
    degraded_reference_policy: def.degraded_reference_policy ?? "loud",
    fanout: def.fanout ?? "user_turn"
  };
}
function stableEquals(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, idx) => stableEquals(item, b[idx]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && stableEquals(a[k], b[k]));
  }
  return false;
}
function redactDisplayValue(value) {
  return stripSecrets(value);
}
function computeTargetPackView(pack, opts) {
  const cloned = deepClone(pack);
  const effectiveScope = { ...cloned.scope };
  if (opts?.skipPlanes) {
    for (const [k, v] of Object.entries(opts.skipPlanes)) {
      if (v) effectiveScope[k] = false;
    }
  }
  if (opts?.keepDefaultDelegation && effectiveScope.delegation) {
    cloned.delegation.backend = "default";
  }
  const remap = opts?.providerRemap;
  if (remap && Object.keys(remap).length > 0) {
    const remapProvider = (p) => p && remap[p] ? remap[p] : p ?? "";
    for (const [k, val] of Object.entries(cloned.auxiliary)) {
      if (!AUX_GLOBAL_KEYS.has(k) && isPlainObject(val) && typeof val.provider === "string") {
        val.provider = remapProvider(val.provider);
      }
    }
    if (cloned.delegation.provider) cloned.delegation.provider = remapProvider(cloned.delegation.provider);
    for (const opt of cloned.delegation.backends?.model_map?.options ?? []) {
      opt.provider = remapProvider(opt.provider);
    }
    for (const preset of Object.values(cloned.moa.presets)) {
      for (const ref of preset.reference_models) {
        ref.provider = remapProvider(ref.provider);
      }
      preset.aggregator.provider = remapProvider(preset.aggregator.provider);
    }
  }
  return { pack: cloned, effectiveScope };
}
function buildStructuralDiff(currentConfig, pack, effectiveScope = pack.scope) {
  const added = [];
  const changed = [];
  const removed = [];
  let unchanged = 0;
  const compareSlot = (plane, path, before, after) => {
    const bClean = redactDisplayValue(before);
    const aClean = redactDisplayValue(after);
    if (before === void 0 && after !== void 0) {
      added.push({ plane, path, kind: "added", before: void 0, after: aClean });
    } else if (before !== void 0 && after === void 0) {
      removed.push({ plane, path, kind: "removed", before: bClean, after: void 0 });
    } else if (!stableEquals(bClean, aClean)) {
      changed.push({ plane, path, kind: "changed", before: bClean, after: aClean });
    } else {
      unchanged += 1;
    }
  };
  if (effectiveScope.auxiliary) {
    const curAux = normalizeAuxiliary(currentConfig.auxiliary);
    for (const k of AUX_GLOBAL_KEYS) {
      compareSlot("auxiliary", `auxiliary.${k}`, curAux[k], pack.auxiliary[k]);
    }
    const allSlots = /* @__PURE__ */ new Set([
      ...Object.keys(curAux).filter((k) => !AUX_GLOBAL_KEYS.has(k) && isPlainObject(curAux[k])),
      ...Object.keys(pack.auxiliary).filter((k) => !AUX_GLOBAL_KEYS.has(k) && isPlainObject(pack.auxiliary[k]))
    ]);
    for (const slot of allSlots) {
      const bSlot = isPlainObject(curAux[slot]) ? stripSecrets(curAux[slot]) : void 0;
      const aSlot = isPlainObject(pack.auxiliary[slot]) ? stripSecrets(pack.auxiliary[slot]) : void 0;
      if (pack.merge_mode.auxiliary === "patch" && aSlot === void 0) {
        unchanged += 1;
        continue;
      }
      const bSummary = bSlot ? { provider: bSlot.provider, model: bSlot.model, reasoning_effort: bSlot.reasoning_effort ?? "" } : void 0;
      const aSummary = aSlot ? { provider: aSlot.provider, model: aSlot.model, reasoning_effort: aSlot.reasoning_effort ?? "" } : void 0;
      if (!stableEquals(bSummary, aSummary) || !stableEquals(bSlot, aSlot)) {
        compareSlot("auxiliary", `auxiliary.${slot}`, bSlot, aSlot);
      } else {
        unchanged += 1;
      }
    }
  }
  if (effectiveScope.delegation) {
    const curDel = normalizeDelegation(currentConfig.delegation);
    compareSlot("delegation", "delegation.backend", curDel.backend, pack.delegation.backend);
    if (pack.delegation.backend === "default" || curDel.backend === "default") {
      compareSlot("delegation", "delegation.provider", curDel.provider ?? "", pack.delegation.provider ?? "");
      compareSlot("delegation", "delegation.model", curDel.model ?? "", pack.delegation.model ?? "");
    }
    const curMM = curDel.backends?.model_map;
    const packMM = pack.delegation.backends?.model_map;
    if (packMM) {
      compareSlot("delegation", "delegation.backends.model_map.default", curMM?.default ?? "", packMM.default);
      compareSlot("delegation", "delegation.backends.model_map.active_preset", curMM?.active_preset ?? "", packMM.active_preset);
      const curByName = new Map((curMM?.options ?? []).map((o) => [o.name, o]));
      const packByName = new Map(packMM.options.map((o) => [o.name, o]));
      for (const [name, opt] of packByName) {
        const prev = curByName.get(name);
        compareSlot("delegation", `delegation.model_map.options.${name}`, prev, opt);
      }
      if (pack.merge_mode.delegation === "replace") {
        for (const [name, prev] of curByName) {
          if (!packByName.has(name)) {
            compareSlot("delegation", `delegation.model_map.options.${name}`, prev, void 0);
          }
        }
      }
      if (!stableEquals(curMM?.presets ?? [], packMM.presets)) {
        compareSlot("delegation", "delegation.model_map.presets", curMM?.presets ?? [], packMM.presets);
      }
    }
    const curPR = curDel.backends?.profile_routes;
    const packPR = pack.delegation.backends?.profile_routes;
    if (packPR && !stableEquals(curPR, packPR)) {
      compareSlot("delegation", "delegation.profile_routes", curPR, packPR);
    }
  }
  if (effectiveScope.moa) {
    const rawCurMoa = isPlainObject(currentConfig.moa) ? currentConfig.moa : {};
    const curMoa = normalizeMoa(rawCurMoa);
    compareSlot("moa", "moa.default_preset", curMoa.default_preset, pack.moa.default_preset);
    compareSlot("moa", "moa.active_preset", curMoa.active_preset, pack.moa.active_preset);
    compareSlot("moa", "moa.privacy_filter", curMoa.privacy_filter, pack.moa.privacy_filter);
    const rawPresets = isPlainObject(rawCurMoa.presets) ? rawCurMoa.presets : curMoa.presets;
    for (const [name, preset] of Object.entries(pack.moa.presets)) {
      compareSlot("moa", `moa.presets.${name}`, rawPresets[name], preset);
    }
    if (pack.merge_mode.moa === "replace") {
      for (const name of Object.keys(rawPresets)) {
        if (!(name in pack.moa.presets)) {
          compareSlot("moa", `moa.presets.${name}`, rawPresets[name], void 0);
        }
      }
    }
  }
  if (effectiveScope.model && pack.model) {
    compareSlot("model", "model", stripSecrets(currentConfig.model), stripSecrets(pack.model));
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    compareSlot("fallback_providers", "fallback_providers", stripSecrets(currentConfig.fallback_providers), stripSecrets(pack.fallback_providers));
  }
  if (effectiveScope.providers && pack.providers) {
    compareSlot("providers", "providers", sanitizeProviderStubs(currentConfig.providers), sanitizeProviderStubs(pack.providers));
  }
  const by_plane = {
    auxiliary: { added: 0, changed: 0, removed: 0 },
    delegation: { added: 0, changed: 0, removed: 0 },
    moa: { added: 0, changed: 0, removed: 0 },
    model: { added: 0, changed: 0, removed: 0 },
    fallback_providers: { added: 0, changed: 0, removed: 0 },
    providers: { added: 0, changed: 0, removed: 0 }
  };
  for (const item of added) by_plane[item.plane].added += 1;
  for (const item of changed) by_plane[item.plane].changed += 1;
  for (const item of removed) by_plane[item.plane].removed += 1;
  return {
    added,
    changed,
    removed,
    unchanged_count: unchanged,
    total_changes: added.length + changed.length + removed.length,
    by_plane
  };
}
function collectPackProviders(pack, scope = pack.scope) {
  const providers = /* @__PURE__ */ new Set();
  const add = (p) => {
    if (typeof p === "string") {
      const s = p.trim();
      if (s && s !== "auto" && s !== "moa") providers.add(s);
    }
  };
  if (scope.auxiliary) {
    for (const [k, v] of Object.entries(pack.auxiliary)) {
      if (!AUX_GLOBAL_KEYS.has(k) && isPlainObject(v)) {
        add(v.provider);
      }
    }
  }
  if (scope.delegation) {
    if (pack.delegation.backend === "default") add(pack.delegation.provider);
    for (const opt of pack.delegation.backends?.model_map?.options ?? []) {
      add(opt.provider);
    }
  }
  if (scope.moa) {
    for (const preset of Object.values(pack.moa.presets)) {
      if (!preset.enabled) continue;
      for (const ref of preset.reference_models) {
        if (ref.enabled !== false) add(ref.provider);
      }
      add(preset.aggregator.provider);
    }
  }
  if (scope.model && pack.model) add(pack.model.provider);
  return [...providers];
}
function yamlScalar(v) {
  if (v === null || v === void 0) return "null";
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  const s = String(v);
  if (s === "") return '""';
  if (/^[a-zA-Z0-9_./-]+$/.test(s) && s !== "true" && s !== "false" && s !== "null" && Number.isNaN(Number(s))) {
    return s;
  }
  return JSON.stringify(s);
}
function toYamlLines(value, indent = 0) {
  const pad = "  ".repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${pad}[]`];
    const lines = [];
    for (const item of value) {
      if (isPlainObject(item) || Array.isArray(item)) {
        const sub = toYamlLines(item, indent + 1);
        if (sub.length > 0) {
          lines.push(`${pad}- ${sub[0].trimStart()}`);
          lines.push(...sub.slice(1));
        } else {
          lines.push(`${pad}- {}`);
        }
      } else {
        lines.push(`${pad}- ${yamlScalar(item)}`);
      }
    }
    return lines;
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value).filter(([, v]) => v !== void 0);
    if (entries.length === 0) return [`${pad}{}`];
    const lines = [];
    for (const [k, v] of entries) {
      const keyStr = /^[a-zA-Z0-9_.-]+$/.test(k) ? k : JSON.stringify(k);
      if (Array.isArray(v)) {
        if (v.length === 0) {
          lines.push(`${pad}${keyStr}: []`);
        } else {
          lines.push(`${pad}${keyStr}:`);
          lines.push(...toYamlLines(v, indent + 1));
        }
      } else if (isPlainObject(v)) {
        if (Object.keys(v).length === 0) {
          lines.push(`${pad}${keyStr}: {}`);
        } else {
          lines.push(`${pad}${keyStr}:`);
          lines.push(...toYamlLines(v, indent + 1));
        }
      } else {
        lines.push(`${pad}${keyStr}: ${yamlScalar(v)}`);
      }
    }
    return lines;
  }
  return [`${pad}${yamlScalar(value)}`];
}
function serializePack(pack, format) {
  const clean = stripSecrets(pack);
  if (format === "json") {
    return JSON.stringify(clean, null, 2);
  }
  return toYamlLines(clean, 0).join("\n") + "\n";
}
function parseYamlScalar(raw) {
  const s = raw.trim();
  if (s === "" || s === "null" || s === "~") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "[]") return [];
  if (s === "{}") return {};
  if (s.startsWith('"') && s.endsWith('"') || s.startsWith("'") && s.endsWith("'")) {
    if (s.startsWith('"')) {
      try {
        return JSON.parse(s);
      } catch {
        return s.slice(1, -1);
      }
    }
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return s;
}
function parseSimpleYaml(text) {
  const rawLines = text.split(/\r?\n/).map((l) => {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < l.length; i += 1) {
      const ch = l[i];
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle && l[i - 1] !== "\\") inDouble = !inDouble;
      else if (ch === "#" && !inSingle && !inDouble && (i === 0 || l[i - 1] === " ")) {
        return l.slice(0, i);
      }
    }
    return l;
  }).filter((l) => l.trim().length > 0);
  if (rawLines.length === 0) return {};
  const lines = rawLines.map((l) => ({
    indent: l.length - l.trimStart().length,
    text: l.trim()
  }));
  let idx = 0;
  const parseBlock = (minIndent) => {
    if (idx >= lines.length) return {};
    if (lines[idx].text.startsWith("- ") || lines[idx].text === "-") {
      const arr = [];
      const listIndent = lines[idx].indent;
      while (idx < lines.length && lines[idx].indent === listIndent && (lines[idx].text.startsWith("- ") || lines[idx].text === "-")) {
        const rest = lines[idx].text.slice(1).trim();
        idx += 1;
        if (!rest) {
          arr.push(parseBlock(listIndent + 1));
        } else {
          const colon = findKeyColon(rest);
          if (colon > 0) {
            const k = unquoteKey(rest.slice(0, colon));
            const vPart = rest.slice(colon + 1).trim();
            const obj2 = {};
            obj2[k] = vPart ? parseYamlScalar(vPart) : parseBlock(listIndent + 2);
            if (idx < lines.length && lines[idx].indent > listIndent && !lines[idx].text.startsWith("- ")) {
              const tail = parseBlock(lines[idx].indent);
              if (isPlainObject(tail)) Object.assign(obj2, tail);
            }
            arr.push(obj2);
          } else {
            arr.push(parseYamlScalar(rest));
          }
        }
      }
      return arr;
    }
    const obj = {};
    const objIndent = lines[idx].indent;
    if (objIndent < minIndent) return {};
    while (idx < lines.length && lines[idx].indent === objIndent && !lines[idx].text.startsWith("- ")) {
      const lineText = lines[idx].text;
      const colon = findKeyColon(lineText);
      if (colon <= 0) {
        idx += 1;
        continue;
      }
      const k = unquoteKey(lineText.slice(0, colon));
      const vPart = lineText.slice(colon + 1).trim();
      idx += 1;
      if (vPart) {
        obj[k] = parseYamlScalar(vPart);
      } else if (idx < lines.length && lines[idx].indent > objIndent) {
        obj[k] = parseBlock(objIndent + 1);
      } else if (idx < lines.length && lines[idx].indent === objIndent && (lines[idx].text.startsWith("- ") || lines[idx].text === "-")) {
        obj[k] = parseBlock(objIndent);
      } else {
        obj[k] = {};
      }
    }
    return obj;
  };
  const findKeyColon = (s) => {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle && s[i - 1] !== "\\") inDouble = !inDouble;
      else if (ch === ":" && !inSingle && !inDouble && (i + 1 === s.length || s[i + 1] === " ")) {
        return i;
      }
    }
    return -1;
  };
  const unquoteKey = (k) => {
    const t = k.trim();
    if (t.startsWith('"') && t.endsWith('"')) {
      try {
        return String(JSON.parse(t));
      } catch {
        return t.slice(1, -1);
      }
    }
    if (t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1);
    return t;
  };
  return parseBlock(0);
}
function parsePackText(rawText) {
  const trimmed = rawText.trim();
  let parsed;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    parsed = JSON.parse(trimmed);
  } else {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = parseSimpleYaml(trimmed);
    }
  }
  return normalizePack(parsed);
}

// src-desktop/transport.ts
import {
  catalogProviderMatches,
  host,
  randomUuid
} from "@hermes/plugin-sdk";
var MAX_CONCURRENT_PER_CONNECTION = 3;
var TARGET_GROUPS_STORAGE_KEY = "target_groups";
var ACTIVE_PACK_STORAGE_KEY = "active_pack_name";
var PRESERVED_SECRET_FIELDS = /* @__PURE__ */ new Set([
  "api_key",
  "token",
  "secret",
  "password",
  "client_secret",
  "private_key",
  "access_token",
  "refresh_token",
  "auth_token"
]);
function isMethodNotFoundError(err) {
  if (!err) return false;
  const anyErr = err;
  if (anyErr.code === -32601) return true;
  const msg = String(anyErr.message ?? err).toLowerCase();
  return msg.includes("-32601") || msg.includes("method not found") || msg.includes("unknown method");
}
function isManagedLockError(err) {
  if (!err) return false;
  const anyErr = err;
  if (anyErr.code === 4030) return true;
  const msg = String(anyErr.message ?? err).toLowerCase();
  return msg.includes("4030") || msg.includes("managed") || msg.includes("locked");
}
function resolveRouteArg(route) {
  if (typeof window !== "undefined" && !("hermesDesktop" in window) && route.mode === "local") {
    return route.targetProfile;
  }
  return route;
}
async function retainRouteSocket(route, options) {
  if (typeof host.retainProfileSocket !== "function") {
    return () => {
    };
  }
  const res = await host.retainProfileSocket(resolveRouteArg(route), options);
  return typeof res === "function" ? res : () => {
  };
}
async function fetchCliJsonConfig(route, options) {
  const sections = ["auxiliary", "delegation", "moa", "model"];
  const combined = {};
  let foundAny = false;
  const routeArg = resolveRouteArg(route);
  await Promise.all(
    sections.map(async (section) => {
      try {
        const res = await host.requestProfile(
          routeArg,
          "cli.exec",
          { argv: ["-p", route.targetProfile, "config", "get", section, "--json"] },
          15e3,
          options
        );
        const text = typeof res?.output === "string" ? res.output : typeof res?.stdout === "string" ? res.stdout : "";
        if (res?.blocked || res?.code !== 0 || !text) return;
        const raw = text.trim();
        const objStart = raw.indexOf("{");
        const arrStart = raw.indexOf("[");
        let start = -1;
        if (objStart >= 0 && arrStart >= 0) start = Math.min(objStart, arrStart);
        else start = Math.max(objStart, arrStart);
        if (start < 0) return;
        const parsed = JSON.parse(raw.slice(start));
        if (parsed !== null && parsed !== void 0) {
          combined[section] = parsed;
          foundAny = true;
        }
      } catch {
      }
    })
  );
  return foundAny ? combined : null;
}
function findPreferredTarget(targets, activeConnId, activeProfile) {
  if (!targets.length) return null;
  const conn = activeConnId || "local";
  const prof = activeProfile || "default";
  const reachable = targets.filter((t) => t.reachable);
  const pool = reachable.length > 0 ? reachable : targets;
  return pool.find((t) => t.connectionId === conn && t.targetProfile === prof) ?? pool.find((t) => t.connectionId === "local" && t.targetProfile === prof) ?? pool.find((t) => t.connectionId === "local" && t.targetProfile === "default") ?? pool.find((t) => t.connectionId === "local") ?? pool[0] ?? null;
}
async function inspectFleetTargetsBatched(targets, activeConnId, activeProfile, maxConcurrency = 4) {
  if (targets.length === 0) return [];
  const preferred = findPreferredTarget(targets, activeConnId, activeProfile);
  const preferredKey = preferred?.key ?? "";
  const indexed = targets.map((target, index) => ({
    target,
    index,
    priority: target.key === preferredKey ? 0 : target.connectionId === "local" || target.connectionKind === "local" ? 1 : 2
  }));
  indexed.sort((a, b) => a.priority - b.priority || a.index - b.index);
  const results = new Array(targets.length);
  let cursor = 0;
  const workerCount = Math.min(Math.max(1, maxConcurrency), indexed.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < indexed.length) {
      const item = indexed[cursor];
      cursor += 1;
      results[item.index] = await inspectTarget(item.target, {
        foreground: item.target.key === preferredKey
      });
    }
  });
  await Promise.all(workers);
  return results;
}
async function discoverFleetTargets() {
  const [connections, roster, routes] = await Promise.all([
    typeof host.connections === "function" ? host.connections().catch(() => [{ id: "local", label: "This device", kind: "local", primary: true }]) : Promise.resolve([{ id: "local", label: "This device", kind: "local", primary: true }]),
    typeof host.agents === "function" ? host.agents().catch(() => null) : Promise.resolve(null),
    typeof host.profileRoutes === "function" ? host.profileRoutes().catch(() => null) : Promise.resolve(null)
  ]);
  const connMap = new Map(connections.map((c) => [c.id, c]));
  const rosterByKey = new Map(
    (roster?.agents ?? []).map((a) => [`${a.connectionId}::${a.targetProfile || a.profile}`, a])
  );
  const sourceStatus = new Map((roster?.sources ?? []).map((s) => [s.connectionId, s]));
  let resolvedRoutes = routes ?? [];
  if (!resolvedRoutes.length) {
    const listed = await host.profiles.list().catch(() => ({ profiles: [{ name: "default" }] }));
    resolvedRoutes = (listed.profiles ?? [{ name: "default" }]).map((p) => ({
      connectionId: "local",
      mode: "local",
      profile: p.name,
      targetProfile: p.name
    }));
  }
  const seen = /* @__PURE__ */ new Set();
  const targets = [];
  for (const route of resolvedRoutes) {
    const key = `${route.connectionId}::${route.targetProfile}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const conn = connMap.get(route.connectionId);
    const rosterEntry = rosterByKey.get(key);
    const srcState = sourceStatus.get(route.connectionId);
    const reachable = rosterEntry?.reachable !== false && (srcState ? srcState.reachable !== false : true);
    const handle = rosterEntry?.handle || `@${route.targetProfile}-${(conn?.label || route.connectionId).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    targets.push({
      key,
      connectionId: route.connectionId,
      connectionLabel: conn?.label || rosterEntry?.connectionLabel || route.connectionId,
      connectionKind: conn?.kind || rosterEntry?.connectionKind || (route.mode === "remote" ? "remote" : "local"),
      profile: route.profile,
      targetProfile: route.targetProfile,
      handle,
      displayName: rosterEntry?.profileMetadata?.display_name || rosterEntry?.profileMetadata?.title || route.targetProfile,
      reachable,
      unreachableReason: !reachable ? srcState?.error || "Machine unreachable" : void 0,
      primary: route.primary,
      route
    });
  }
  for (const agent of roster?.agents ?? []) {
    const tp = agent.targetProfile || agent.profile;
    const key = `${agent.connectionId}::${tp}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const srcState = sourceStatus.get(agent.connectionId);
    targets.push({
      key,
      connectionId: agent.connectionId,
      connectionLabel: agent.connectionLabel,
      connectionKind: agent.connectionKind,
      profile: agent.profile,
      targetProfile: tp,
      handle: agent.handle,
      displayName: agent.profileMetadata?.display_name || agent.profileMetadata?.title || tp,
      reachable: false,
      unreachableReason: srcState?.error || "Target offline or sleeping",
      route: {
        connectionId: agent.connectionId,
        mode: agent.connectionKind === "local" ? "local" : "remote",
        profile: agent.profile,
        targetProfile: tp
      }
    });
  }
  const unreachableSources = (roster?.sources ?? []).filter((s) => !s.reachable).map((s) => ({ connectionId: s.connectionId, label: s.label, error: s.error }));
  return { targets, unreachableSources };
}
async function inspectTarget(target, opts) {
  if (!target.reachable) {
    return {
      target,
      ok: false,
      error: target.unreachableReason || "Target unreachable",
      tier: "B",
      mtime: 0,
      rawConfig: {},
      normalizedAux: normalizeAuxiliary({}),
      normalizedDelegation: normalizeDelegation({}),
      normalizedMoa: normalizeMoa({}),
      authenticatedProviders: [],
      catalogProviders: [],
      advancedDelegationActive: false,
      availableProfilesOnMachine: [],
      managedError: null,
      lockedSections: [],
      preflightIssues: [
        {
          severity: "error",
          code: "unreachable",
          message: target.unreachableReason || `${target.handle} is offline or unreachable.`
        }
      ]
    };
  }
  const reqOpts = opts?.foreground ? { spawnPriority: "foreground" } : void 0;
  const routeArg = resolveRouteArg(target.route);
  const fullTimeout = opts?.foreground ? 25e3 : 15e3;
  const optsTimeout = opts?.foreground ? 15e3 : 8e3;
  const release = await retainRouteSocket(target.route, reqOpts);
  try {
    const [fullRes, mtimeRes, modelOptsRes, runtimeRes, pingRes] = await Promise.all([
      host.requestProfile(
        routeArg,
        "config.get",
        { key: "full" },
        fullTimeout,
        reqOpts
      ),
      host.requestProfile(routeArg, "config.get", { key: "mtime" }, 1e4, reqOpts).catch(() => null),
      host.requestProfile(
        routeArg,
        "model.options",
        { explicit_only: true },
        optsTimeout,
        reqOpts
      ).catch(() => null),
      host.requestProfile(
        routeArg,
        "runtime.describe",
        {},
        5e3,
        reqOpts
      ).catch(() => null),
      host.requestProfile(
        routeArg,
        "plugin.fleet-model-matrix.ping",
        { profile: target.targetProfile },
        5e3,
        reqOpts
      ).catch(() => null)
    ]);
    const rawConfig = isPlainObject(fullRes?.config) ? fullRes.config : {};
    let mtime = typeof mtimeRes?.mtime === "number" ? mtimeRes.mtime : 0;
    let safeConfig = stripSecrets(rawConfig);
    let tierAState = null;
    const hasPluginRpc = Boolean(
      pingRes?.ok && (!pingRes.profile || pingRes.profile === target.targetProfile)
    );
    if (hasPluginRpc) {
      const candidate = await host.requestProfile(
        routeArg,
        "plugin.fleet-model-matrix.inspect_profile",
        { profile: target.targetProfile },
        1e4,
        reqOpts
      ).catch(() => null);
      if (candidate?.ok && (!candidate.profile || candidate.profile === target.targetProfile)) {
        tierAState = candidate;
      }
    }
    if (tierAState) {
      if (typeof tierAState.mtime === "number") mtime = tierAState.mtime;
      const tierASections = {};
      for (const sec of ["auxiliary", "delegation", "moa", "model", "fallback_providers", "providers"]) {
        if (tierAState[sec] !== void 0) {
          tierASections[sec] = tierAState[sec];
        }
      }
      safeConfig = { ...safeConfig, ...stripSecrets(tierASections) };
    } else if (!("auxiliary" in safeConfig) && !("delegation" in safeConfig) && !("moa" in safeConfig)) {
      const cliCfg = await fetchCliJsonConfig(target.route, reqOpts);
      if (cliCfg) {
        safeConfig = { ...safeConfig, ...stripSecrets(cliCfg) };
      }
    }
    const catalogProviders = (modelOptsRes?.providers ?? []).map((p) => ({
      slug: p.slug,
      name: p.name,
      aliases: p.aliases,
      configured: p.configured,
      auth_type: p.auth_type
    }));
    const authenticatedProviders = catalogProviders.filter((p) => p.configured !== false).map((p) => p.slug);
    const pluginsCfg = isPlainObject(rawConfig.plugins) ? rawConfig.plugins : {};
    const pluginEntries = isPlainObject(pluginsCfg.entries) ? pluginsCfg.entries : {};
    const runtimePluginList = Array.isArray(runtimeRes?.plugins) ? runtimeRes.plugins : [];
    const advEntry = pluginEntries["advanced-delegation"];
    const advFromConfig = isPlainObject(advEntry) ? advEntry.enabled !== false : false;
    const advFromRuntime = runtimePluginList.some(
      (p) => p === "advanced-delegation" || isPlainObject(p) && p.name === "advanced-delegation" && p.enabled !== false
    );
    const advancedDelegationActive = Boolean(
      pingRes?.advanced_delegation_active || tierAState?.advanced_delegation_active || tierAState?.delegation?.advanced_delegation_active || advFromConfig || advFromRuntime
    );
    const rawModel = isPlainObject(safeConfig.model) ? safeConfig.model : {};
    if (typeof rawModel.default === "string" && rawModel.default) {
      target.primaryModel = rawModel.default;
    }
    return {
      target,
      ok: true,
      tier: hasPluginRpc ? "A" : "B",
      mtime,
      rawConfig: safeConfig,
      normalizedAux: normalizeAuxiliary(safeConfig.auxiliary),
      normalizedDelegation: normalizeDelegation(safeConfig.delegation),
      normalizedMoa: normalizeMoa(safeConfig.moa),
      authenticatedProviders,
      catalogProviders,
      advancedDelegationActive,
      availableProfilesOnMachine: [],
      managedError: tierAState?.managed ?? null,
      lockedSections: Array.isArray(tierAState?.locked_sections) ? tierAState.locked_sections : [],
      preflightIssues: []
    };
  } catch (err) {
    return {
      target,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      tier: "B",
      mtime: 0,
      rawConfig: {},
      normalizedAux: normalizeAuxiliary({}),
      normalizedDelegation: normalizeDelegation({}),
      normalizedMoa: normalizeMoa({}),
      authenticatedProviders: [],
      catalogProviders: [],
      advancedDelegationActive: false,
      availableProfilesOnMachine: [],
      managedError: isManagedLockError(err) ? String(err) : null,
      lockedSections: [],
      preflightIssues: [
        {
          severity: "error",
          code: isManagedLockError(err) ? "managed_or_locked" : "unreachable",
          message: err instanceof Error ? err.message : String(err)
        }
      ]
    };
  } finally {
    release();
  }
}
function evaluateTargetPreflight(inspection, pack, allTargetsOnMachine, decision) {
  if (!inspection.ok) {
    return inspection.preflightIssues;
  }
  const issues = [];
  const { pack: effectivePack, effectiveScope } = computeTargetPackView(pack, decision);
  if (inspection.managedError) {
    issues.push({
      severity: "error",
      code: "managed_or_locked",
      message: inspection.managedError
    });
  }
  for (const sec of inspection.lockedSections) {
    if (effectiveScope[sec]) {
      issues.push({
        severity: "error",
        code: "managed_or_locked",
        plane: sec,
        canSkipPlane: sec,
        message: `Section "${sec}" is locked by managed scope on ${inspection.target.handle}.`
      });
    }
  }
  const usedProviders = collectPackProviders(effectivePack, effectiveScope);
  if (inspection.catalogProviders.length > 0) {
    for (const providerId of usedProviders) {
      const match = inspection.catalogProviders.find((cp) => catalogProviderMatches(cp, providerId));
      if (!match || match.configured === false) {
        issues.push({
          severity: "warning",
          code: "missing_credentials",
          provider: providerId,
          message: `Provider "${providerId}" is not configured/authenticated on ${inspection.target.handle}.`
        });
      }
    }
  }
  if (effectiveScope.delegation && (effectivePack.delegation.backend === "model_map" || effectivePack.delegation.backend === "profile_routes") && !inspection.advancedDelegationActive) {
    issues.push({
      severity: "warning",
      code: "missing_advanced_delegation",
      plane: "delegation",
      canSkipPlane: "delegation",
      canKeepDefaultDelegation: true,
      message: `advanced-delegation plugin is not active on ${inspection.target.handle}; core will fail closed on delegate_task unless backend stays "default".`
    });
  }
  if (effectiveScope.delegation && effectivePack.delegation.backend === "profile_routes") {
    const profileRoutes = effectivePack.delegation.backends?.profile_routes?.profiles ?? [];
    for (const pr of profileRoutes) {
      if (allTargetsOnMachine.length > 0 && !allTargetsOnMachine.includes(pr.name)) {
        issues.push({
          severity: "warning",
          code: "missing_profile_route",
          plane: "delegation",
          canSkipPlane: "delegation",
          message: `Profile "${pr.name}" referenced by profile_routes does not exist on ${inspection.target.connectionLabel}.`
        });
      }
    }
  }
  for (const vIssue of validatePack(effectivePack)) {
    if (vIssue.severity === "error" || vIssue.severity === "warning") {
      issues.push({
        severity: vIssue.severity,
        code: "thinking_bounds",
        message: vIssue.message
      });
    }
  }
  return issues;
}
var PACKS_INDEX_FILE = "packs/index.json";
var SNAPSHOTS_INDEX_FILE = "snapshots/index.json";
function toFlatDataFilename(relPath) {
  if (relPath === PACKS_INDEX_FILE) return "packs-index.json";
  if (relPath === SNAPSHOTS_INDEX_FILE) return "snapshots-index.json";
  if (relPath.startsWith("packs/")) return `pack--${relPath.slice("packs/".length)}`;
  if (relPath.startsWith("snapshots/")) return `snap--${relPath.slice("snapshots/".length)}`;
  return relPath.replace(/\//g, "--");
}
async function readJsonFile(ctx, relPath, fallback) {
  if (ctx.files) {
    const flat = toFlatDataFilename(relPath);
    if (typeof ctx.files.readText === "function") {
      try {
        const res = await ctx.files.readText("data", flat);
        if (res?.ok && typeof res.text === "string" && res.text.trim()) {
          return JSON.parse(res.text);
        }
      } catch {
      }
    }
    if (typeof ctx.files.read === "function") {
      try {
        const raw = await ctx.files.read("data", relPath);
        if (raw) return JSON.parse(raw);
      } catch {
      }
    }
  }
  return ctx.storage.get(`files_fallback:${relPath}`, fallback);
}
async function writeJsonFile(ctx, relPath, data) {
  ctx.storage.set(`files_fallback:${relPath}`, data);
  if (!ctx.files) return;
  const serialized = JSON.stringify(data, null, 2);
  const flat = toFlatDataFilename(relPath);
  if (typeof ctx.files.writeText === "function") {
    try {
      const res = await ctx.files.writeText("data", flat, serialized);
      if (res?.ok) return;
    } catch {
    }
  }
  if (typeof ctx.files.write === "function") {
    try {
      await ctx.files.write("data", relPath, serialized);
    } catch {
    }
  }
}
function normalizePackSummary(raw) {
  if (!isPlainObject(raw)) return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return null;
  const counts = isPlainObject(raw.counts) ? raw.counts : {};
  const rawScope = isPlainObject(raw.scope) ? raw.scope : {};
  const baseScope = defaultScope();
  const scope = {
    auxiliary: typeof rawScope.auxiliary === "boolean" ? rawScope.auxiliary : baseScope.auxiliary,
    delegation: typeof rawScope.delegation === "boolean" ? rawScope.delegation : baseScope.delegation,
    moa: typeof rawScope.moa === "boolean" ? rawScope.moa : baseScope.moa,
    model: typeof rawScope.model === "boolean" ? rawScope.model : baseScope.model,
    fallback_providers: typeof rawScope.fallback_providers === "boolean" ? rawScope.fallback_providers : baseScope.fallback_providers,
    providers: typeof rawScope.providers === "boolean" ? rawScope.providers : baseScope.providers
  };
  const toCount = (primary, fallback) => {
    const n = Number(primary ?? fallback ?? 0);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
  };
  return {
    name,
    title: typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : name,
    description: typeof raw.description === "string" ? raw.description : "",
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : "",
    source_hint: typeof raw.source_hint === "string" ? raw.source_hint : "",
    scope,
    aux_configured_count: toCount(raw.aux_configured_count, counts.aux_slots),
    routes_count: toCount(raw.routes_count, counts.delegation_routes),
    moa_presets_count: toCount(raw.moa_presets_count, counts.moa_presets)
  };
}
async function listStoredPacks(ctx) {
  const index = await readJsonFile(ctx, PACKS_INDEX_FILE, {});
  const localPacks = Object.values(index).map(normalizePackSummary).filter((p) => p !== null);
  try {
    const res = await host.request("plugin.fleet-model-matrix.list_packs", {}, 8e3);
    if (Array.isArray(res?.packs)) {
      const merged = /* @__PURE__ */ new Map();
      for (const p of localPacks) merged.set(p.name, p);
      for (const rawItem of res.packs) {
        const norm = normalizePackSummary(rawItem);
        if (norm) merged.set(norm.name, norm);
      }
      return [...merged.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }
  } catch {
  }
  return localPacks.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
async function loadStoredPack(ctx, name) {
  const raw = await readJsonFile(ctx, `packs/${name}.json`, null);
  if (raw) return normalizePack(raw);
  try {
    const res = await host.request(
      "plugin.fleet-model-matrix.get_pack",
      { name },
      8e3
    );
    if (res?.pack) return normalizePack(res.pack);
  } catch (err) {
    if (!isMethodNotFoundError(err)) {
    }
  }
  if (typeof ctx.rest === "function") {
    try {
      const restRes = await ctx.rest(
        `/packs/${encodeURIComponent(name)}`
      );
      if (restRes?.pack) return normalizePack(restRes.pack);
    } catch {
    }
  }
  return null;
}
async function saveStoredPack(ctx, pack) {
  const clean = normalizePack({ ...pack, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
  await writeJsonFile(ctx, `packs/${clean.name}.json`, clean);
  const index = await readJsonFile(ctx, PACKS_INDEX_FILE, {});
  index[clean.name] = summarizePack(clean);
  await writeJsonFile(ctx, PACKS_INDEX_FILE, index);
  try {
    await host.request("plugin.fleet-model-matrix.save_pack", { pack: clean, overwrite: true }, 8e3);
  } catch {
  }
  return clean;
}
async function deleteStoredPack(ctx, name) {
  const index = await readJsonFile(ctx, PACKS_INDEX_FILE, {});
  delete index[name];
  await writeJsonFile(ctx, PACKS_INDEX_FILE, index);
  ctx.storage.remove(`files_fallback:packs/${name}.json`);
  const flat = toFlatDataFilename(`packs/${name}.json`);
  if (typeof ctx.files?.trash === "function") {
    try {
      await ctx.files.trash("data", flat);
    } catch {
    }
  } else if (typeof ctx.files?.delete === "function") {
    try {
      await ctx.files.delete("data", `packs/${name}.json`);
    } catch {
    }
  }
  try {
    await host.request("plugin.fleet-model-matrix.delete_pack", { name }, 8e3);
  } catch {
  }
}
async function saveClientSnapshot(ctx, snap) {
  const sanitized = {
    ...snap,
    sections: stripSecrets(snap.sections)
  };
  await writeJsonFile(ctx, `snapshots/${sanitized.snapshot_id}.json`, sanitized);
  const index = await readJsonFile(ctx, SNAPSHOTS_INDEX_FILE, []);
  const next = [sanitized, ...index.filter((s) => s.snapshot_id !== sanitized.snapshot_id)].slice(0, 100);
  await writeJsonFile(ctx, SNAPSHOTS_INDEX_FILE, next);
}
async function listAllSnapshots(ctx, targets) {
  const localList = await readJsonFile(ctx, SNAPSHOTS_INDEX_FILE, []);
  const byId = new Map(localList.map((s) => [s.snapshot_id, s]));
  const reachable = targets.filter((t) => t.reachable).slice(0, 12);
  await Promise.all(
    reachable.map(async (target) => {
      try {
        const res = await host.requestProfile(
          resolveRouteArg(target.route),
          "plugin.fleet-model-matrix.list_snapshots",
          { profile: target.targetProfile },
          8e3
        );
        for (const snap of res?.snapshots ?? []) {
          if (!byId.has(snap.snapshot_id)) {
            byId.set(snap.snapshot_id, {
              ...snap,
              connection_id: target.connectionId,
              handle: target.handle,
              tier: "A"
            });
          }
        }
      } catch {
      }
    })
  );
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
function loadTargetGroups(ctx) {
  return ctx.storage.get(TARGET_GROUPS_STORAGE_KEY, []);
}
function saveTargetGroups(ctx, groups) {
  ctx.storage.set(TARGET_GROUPS_STORAGE_KEY, groups);
}
function getStoredActivePackName(ctx) {
  return ctx.storage.get(ACTIVE_PACK_STORAGE_KEY, "");
}
function setStoredActivePackName(ctx, name) {
  ctx.storage.set(ACTIVE_PACK_STORAGE_KEY, name);
}
function buildTierBCommands(targetProfile, pack, effectiveScope, rawBefore) {
  const commands = [];
  const pushCmd = (key, value, force = false) => {
    commands.push({ key, value, force });
  };
  if (effectiveScope.auxiliary) {
    for (const gk of AUX_GLOBAL_KEYS) {
      pushCmd(`auxiliary.${gk}`, pack.auxiliary[gk]);
    }
    for (const [slotKey, slotVal] of Object.entries(pack.auxiliary)) {
      if (AUX_GLOBAL_KEYS.has(slotKey) || !isPlainObject(slotVal)) continue;
      const slot = slotVal;
      const leafOrder = [
        "provider",
        "model",
        "base_url",
        "timeout",
        "reasoning_effort",
        "extra_body",
        "fallback_chain",
        "enabled",
        "download_timeout",
        "no_progress_timeout",
        "prefer_fast_model",
        "model_upgrade_enabled",
        "language",
        "api_mode",
        "max_input_tokens"
      ];
      for (const leaf of leafOrder) {
        if (leaf in slot && slot[leaf] !== void 0) {
          pushCmd(`auxiliary.${slotKey}.${leaf}`, slot[leaf]);
        }
      }
    }
  }
  if (effectiveScope.delegation) {
    const d = pack.delegation;
    pushCmd("delegation.backend", d.backend);
    if (d.model !== void 0) pushCmd("delegation.model", d.model);
    if (d.provider !== void 0 && d.provider !== "auto") pushCmd("delegation.provider", d.provider);
    if (d.base_url !== void 0) pushCmd("delegation.base_url", d.base_url);
    if (d.api_mode !== void 0) pushCmd("delegation.api_mode", d.api_mode);
    if (d.reasoning_effort !== void 0) pushCmd("delegation.reasoning_effort", d.reasoning_effort);
    if (d.max_concurrent_children !== void 0) pushCmd("delegation.max_concurrent_children", d.max_concurrent_children);
    if (d.max_iterations !== void 0) pushCmd("delegation.max_iterations", d.max_iterations);
    if (d.max_spawn_depth !== void 0) pushCmd("delegation.max_spawn_depth", d.max_spawn_depth);
    if (d.child_timeout_seconds !== void 0) pushCmd("delegation.child_timeout_seconds", d.child_timeout_seconds);
    if (d.max_summary_chars !== void 0) pushCmd("delegation.max_summary_chars", d.max_summary_chars);
    if (d.inherit_mcp_toolsets !== void 0) pushCmd("delegation.inherit_mcp_toolsets", d.inherit_mcp_toolsets);
    if (d.fallback_providers !== void 0 && d.fallback_providers !== null) {
      const beforeDel = isPlainObject(rawBefore.delegation) ? rawBefore.delegation : {};
      const beforeFallbacks = Array.isArray(beforeDel.fallback_providers) ? beforeDel.fallback_providers : [];
      const keyByRoute = /* @__PURE__ */ new Map();
      for (const bf of beforeFallbacks) {
        if (isPlainObject(bf) && typeof bf.api_key === "string" && bf.api_key) {
          keyByRoute.set(`${String(bf.provider ?? "")}::${String(bf.model ?? "")}`, bf.api_key);
        }
      }
      const nextFallbacks = deepClone(stripSecrets(d.fallback_providers));
      for (const fb of nextFallbacks) {
        const existingKey = keyByRoute.get(`${String(fb.provider ?? "")}::${String(fb.model ?? "")}`);
        if (existingKey && !fb.api_key) {
          fb.api_key = existingKey;
        } else if (!existingKey && !fb.api_key) {
          delete fb.api_key;
        }
      }
      pushCmd("delegation.fallback_providers", nextFallbacks);
    }
    if (d.backends?.model_map) {
      const beforeMM = isPlainObject(rawBefore.delegation) && isPlainObject(rawBefore.delegation.backends) && isPlainObject(rawBefore.delegation.backends.model_map) ? rawBefore.delegation.backends.model_map : {};
      const beforeOpts = Array.isArray(beforeMM.options) ? beforeMM.options : [];
      const secretKeyByRoute = /* @__PURE__ */ new Map();
      for (const bo of beforeOpts) {
        if (isPlainObject(bo) && typeof bo.name === "string" && typeof bo.api_key === "string" && bo.api_key) {
          secretKeyByRoute.set(bo.name, bo.api_key);
        }
      }
      const nextMM = deepClone(d.backends.model_map);
      for (const opt of nextMM.options) {
        if (PRESERVED_SECRET_FIELDS.has("api_key")) {
          const existingKey = secretKeyByRoute.get(opt.name);
          if (existingKey && !opt.api_key) {
            opt.api_key = existingKey;
          } else if (!existingKey) {
            delete opt.api_key;
          }
        }
      }
      pushCmd("delegation.backends.model_map", nextMM);
    }
    if (d.backends?.profile_routes) {
      pushCmd("delegation.backends.profile_routes", d.backends.profile_routes);
    }
  }
  if (effectiveScope.moa) {
    if (pack.merge_mode.moa === "patch") {
      for (const [presetName, presetObj] of Object.entries(pack.moa.presets)) {
        pushCmd(`moa.presets.${presetName}`, presetObj);
      }
    } else {
      pushCmd("moa.presets", pack.moa.presets, true);
    }
    pushCmd("moa.default_preset", pack.moa.default_preset);
    pushCmd("moa.active_preset", pack.moa.active_preset);
    pushCmd("moa.privacy_filter", pack.moa.privacy_filter);
    const flattened = buildFlattenedMoaFields(pack.moa);
    for (const [k, v] of Object.entries(flattened)) {
      pushCmd(`moa.${k}`, v);
    }
  }
  if (effectiveScope.model && pack.model) {
    if (pack.model.default !== void 0) pushCmd("model.default", pack.model.default);
    if (pack.model.provider !== void 0) pushCmd("model.provider", pack.model.provider);
    if (pack.model.base_url !== void 0) pushCmd("model.base_url", pack.model.base_url);
    if (pack.model.reasoning_effort !== void 0) pushCmd("model.reasoning_effort", pack.model.reasoning_effort);
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    pushCmd("fallback_providers", stripSecrets(pack.fallback_providers), true);
  }
  if (effectiveScope.providers && pack.providers) {
    const cleanStubs = sanitizeProviderStubs(pack.providers) ?? {};
    for (const [slug, stub] of Object.entries(cleanStubs)) {
      for (const [leaf, val] of Object.entries(stub)) {
        if (!PRESERVED_SECRET_FIELDS.has(leaf.toLowerCase()) && val !== void 0) {
          pushCmd(`providers.${slug}.${leaf}`, val);
        }
      }
    }
  }
  void targetProfile;
  return commands;
}
async function execCliSet(route, cmd) {
  const serialized = typeof cmd.value === "string" ? cmd.value : JSON.stringify(cmd.value);
  const argv = ["-p", route.targetProfile, "config", "set"];
  if (cmd.force) argv.push("--force");
  argv.push(cmd.key, serialized);
  const res = await host.requestProfile(resolveRouteArg(route), "cli.exec", { argv }, 3e4);
  if (res?.blocked || res?.code !== 0) {
    const detail = res?.stderr || res?.error || res?.output || res?.stdout || `cli.exec failed (code=${String(res?.code)})`;
    throw new Error(`cli.exec config set ${cmd.key} aborted: ${detail}`);
  }
}
async function pushPackToTarget(ctx, inspection, pack, decision) {
  const target = inspection.target;
  if (!decision.selected) {
    return { targetKey: target.key, handle: target.handle, status: "skipped", message: "Not selected" };
  }
  if (!inspection.ok) {
    return { targetKey: target.key, handle: target.handle, status: "error", message: inspection.error || "Target offline" };
  }
  const { pack: targetPack, effectiveScope } = computeTargetPackView(pack, decision);
  const enabledPlanes = Object.keys(effectiveScope).filter((p) => effectiveScope[p]);
  if (enabledPlanes.length === 0) {
    return { targetKey: target.key, handle: target.handle, status: "skipped", message: "All planes skipped for this target" };
  }
  const routeArg = resolveRouteArg(target.route);
  const release = await retainRouteSocket(target.route, { spawnPriority: "foreground" });
  try {
    if (inspection.tier === "A") {
      try {
        const res = await host.requestProfile(
          routeArg,
          "plugin.fleet-model-matrix.apply_pack",
          {
            profile: target.targetProfile,
            pack: targetPack,
            expected_mtime: inspection.mtime,
            merge_mode: targetPack.merge_mode,
            scope: effectiveScope,
            dry_run: false,
            snapshot_label: `Pre-push: ${targetPack.title || targetPack.name}`
          },
          45e3,
          { spawnPriority: "foreground" }
        );
        if (res?.ok) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: "verified",
            tier: "A",
            verified: true,
            snapshotId: res.snapshot_id,
            newMtime: res.new_mtime,
            verifiedChanges: res.verified_diff?.total_changes ?? 0,
            message: "Atomic RPC applied & verified"
          };
        }
        if (res?.code === "revision_conflict") {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: "conflict",
            tier: "A",
            message: res.detail || "Target config.yaml changed since preview; re-run diff."
          };
        }
        return {
          targetKey: target.key,
          handle: target.handle,
          status: "error",
          tier: "A",
          message: res?.detail || "Tier-A apply_pack rejected"
        };
      } catch (err) {
        if (!isMethodNotFoundError(err)) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: isManagedLockError(err) ? "error" : "error",
            tier: "A",
            message: err instanceof Error ? err.message : String(err)
          };
        }
      }
    }
    const mtimeCheck = await host.requestProfile(
      routeArg,
      "config.get",
      { key: "mtime" },
      15e3,
      { spawnPriority: "foreground" }
    );
    const liveMtime = typeof mtimeCheck?.mtime === "number" ? mtimeCheck.mtime : 0;
    if (Math.abs(liveMtime - inspection.mtime) > 1e-6) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: "conflict",
        tier: "B",
        message: "Target config.yaml changed since preview; re-run diff."
      };
    }
    const snapshotId = `snap_${(/* @__PURE__ */ new Date()).toISOString().replace(/[-:.]/g, "").slice(0, 15)}_${randomUuid().slice(0, 6)}`;
    const sectionsBefore = {};
    const hadKeys = [];
    for (const plane of enabledPlanes) {
      if (plane in inspection.rawConfig) {
        hadKeys.push(plane);
        sectionsBefore[plane] = stripSecrets(inspection.rawConfig[plane]);
      }
    }
    const snap = {
      version: 1,
      snapshot_id: snapshotId,
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      connection_id: target.connectionId,
      profile: target.targetProfile,
      handle: target.handle,
      label: `Pre-push: ${targetPack.title || targetPack.name}`,
      pack_name: targetPack.name,
      tier: "B",
      mtime_before: liveMtime,
      sections: sectionsBefore,
      had_keys: hadKeys
    };
    await saveClientSnapshot(ctx, snap);
    let liveRawForKeyPreservation = inspection.rawConfig;
    try {
      const liveFull = await host.requestProfile(
        routeArg,
        "config.get",
        { key: "full" },
        15e3,
        { spawnPriority: "foreground" }
      );
      if (isPlainObject(liveFull?.config)) {
        liveRawForKeyPreservation = liveFull.config;
      }
    } catch {
    }
    const commands = buildTierBCommands(target.targetProfile, targetPack, effectiveScope, liveRawForKeyPreservation);
    for (const cmd of commands) {
      await execCliSet(target.route, cmd);
    }
    const [afterFull, afterMtime] = await Promise.all([
      host.requestProfile(
        routeArg,
        "config.get",
        { key: "full" },
        3e4,
        { spawnPriority: "foreground" }
      ),
      host.requestProfile(
        routeArg,
        "config.get",
        { key: "mtime" },
        15e3,
        { spawnPriority: "foreground" }
      )
    ]);
    let afterCfg = isPlainObject(afterFull?.config) ? afterFull.config : {};
    if (!("auxiliary" in afterCfg) && !("delegation" in afterCfg) && !("moa" in afterCfg)) {
      const cliAfter = await fetchCliJsonConfig(target.route);
      if (cliAfter) afterCfg = { ...afterCfg, ...cliAfter };
    }
    const remainingDiff = buildStructuralDiff(afterCfg, targetPack, effectiveScope);
    const newMtime = typeof afterMtime?.mtime === "number" ? afterMtime.mtime : liveMtime;
    snap.mtime_after = newMtime;
    await saveClientSnapshot(ctx, snap);
    if (remainingDiff.total_changes > 0) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: "error",
        tier: "B",
        verified: false,
        snapshotId,
        newMtime,
        verifiedChanges: remainingDiff.total_changes,
        message: `Readback verification failed: ${remainingDiff.total_changes} residual difference(s) remain.`
      };
    }
    return {
      targetKey: target.key,
      handle: target.handle,
      status: "verified",
      tier: "B",
      verified: true,
      snapshotId,
      newMtime,
      verifiedChanges: 0,
      message: "Tier-B RPC applied & readback verified"
    };
  } catch (err) {
    return {
      targetKey: target.key,
      handle: target.handle,
      status: "error",
      tier: inspection.tier,
      message: err instanceof Error ? err.message : String(err)
    };
  } finally {
    release();
  }
}
async function pushPackToFleet(ctx, inspections, pack, decisions, onProgress) {
  const byConn = /* @__PURE__ */ new Map();
  for (const insp of inspections) {
    const dec = decisions[insp.target.key];
    if (!dec?.selected) {
      onProgress({ targetKey: insp.target.key, handle: insp.target.handle, status: "skipped", message: "Not selected" });
      continue;
    }
    const list = byConn.get(insp.target.connectionId) ?? [];
    list.push(insp);
    byConn.set(insp.target.connectionId, list);
  }
  const results = [];
  await Promise.all(
    [...byConn.values()].map(async (connTargets) => {
      let cursor = 0;
      const workers = Array.from({ length: Math.min(MAX_CONCURRENT_PER_CONNECTION, connTargets.length) }, async () => {
        while (cursor < connTargets.length) {
          const idx = cursor;
          cursor += 1;
          const insp = connTargets[idx];
          onProgress({ targetKey: insp.target.key, handle: insp.target.handle, status: "running", tier: insp.tier });
          const outcome = await pushPackToTarget(ctx, insp, pack, decisions[insp.target.key]);
          results.push(outcome);
          onProgress(outcome);
        }
      });
      await Promise.all(workers);
    })
  );
  return results;
}
async function rollbackSnapshot(snapshot, targets) {
  const target = targets.find(
    (t) => (snapshot.connection_id ? t.connectionId === snapshot.connection_id : true) && t.targetProfile === snapshot.profile
  ) ?? targets[0];
  if (!target) {
    return { ok: false, message: `Target profile "${snapshot.profile}" not found in connected fleet.` };
  }
  const routeArg = resolveRouteArg(target.route);
  const release = await retainRouteSocket(target.route, { spawnPriority: "foreground" });
  try {
    if (snapshot.tier === "A") {
      try {
        const res = await host.requestProfile(
          routeArg,
          "plugin.fleet-model-matrix.rollback_snapshot",
          { profile: target.targetProfile, snapshot_id: snapshot.snapshot_id },
          3e4,
          { spawnPriority: "foreground" }
        );
        if (res?.ok) {
          return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id}.` };
        }
        return { ok: false, message: res?.detail || "Rollback rejected by target backend." };
      } catch (err) {
        if (!isMethodNotFoundError(err)) {
          return { ok: false, message: err instanceof Error ? err.message : String(err) };
        }
      }
    }
    for (const sec of snapshot.had_keys) {
      if (sec in snapshot.sections) {
        const val = snapshot.sections[sec];
        if (sec === "auxiliary" && isPlainObject(val)) {
          for (const [k, v] of Object.entries(val)) {
            if (isPlainObject(v)) {
              for (const [leaf, lv] of Object.entries(v)) {
                if (!PRESERVED_SECRET_FIELDS.has(leaf.toLowerCase())) {
                  await execCliSet(target.route, { key: `auxiliary.${k}.${leaf}`, value: lv });
                }
              }
            } else {
              await execCliSet(target.route, { key: `auxiliary.${k}`, value: v });
            }
          }
        } else {
          await execCliSet(target.route, { key: sec, value: val, force: true });
        }
      }
    }
    await host.requestProfile(routeArg, "config.get", { key: "full" }, 3e4, { spawnPriority: "foreground" });
    return { ok: true, message: `Restored ${target.handle} via Tier-B snapshot ${snapshot.snapshot_id}.` };
  } finally {
    release();
  }
}

// src-desktop/components/AuxiliaryEditor.tsx
import {
  Badge as Badge2,
  Button as Button2,
  Codicon as Codicon2,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DisclosureCaret,
  Input,
  ListRow,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleRow
} from "@hermes/plugin-sdk";
import { useState as useState2 } from "react";

// src-desktop/components/ModelSlotPicker.tsx
import {
  Badge,
  Button,
  Codicon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ModelCatalogMenu,
  ModelMenuCloseContext,
  reasoningEffortLabel,
  Tip
} from "@hermes/plugin-sdk";
import { useCallback, useMemo, useRef, useState } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
function ModelSlotPicker({
  provider,
  model,
  reasoningEffort = "",
  serviceTier = "",
  allowAuto = true,
  allowSpeed = false,
  ownerConnectionId,
  profile,
  disabled = false,
  onChange,
  onResetAuto,
  label
}) {
  const [open, setOpen] = useState(false);
  const pickSeq = useRef(0);
  const normEffort = reasoningEffort === false ? "none" : reasoningEffort || "";
  const isAuto = !provider || provider === "auto" || !model && allowAuto;
  const closeMenu = useCallback(() => setOpen(false), []);
  const thinkingIssues = useMemo(() => {
    if (isAuto) return [];
    return validateThinkingEffort(provider, model, normEffort, "reasoning_effort");
  }, [isAuto, model, normEffort, provider]);
  const controller = useMemo(() => {
    const ctrl = {
      allowSpeed,
      beginSelect: () => {
        pickSeq.current += 1;
        return pickSeq.current;
      },
      current: {
        provider: isAuto ? "" : provider,
        model: isAuto ? "" : model,
        effort: normEffort,
        fast: serviceTier === "fast" || serviceTier === "ultrafast",
        serviceTier: serviceTier || void 0
      },
      presetFor: () => ({
        effort: normEffort || void 0,
        fast: serviceTier === "fast" || serviceTier === "ultrafast",
        serviceTier: serviceTier || void 0
      }),
      select: (selectedModel, selectedProvider) => {
        const clamped = clampThinkingEffort(selectedProvider, selectedModel, normEffort);
        onChange({
          provider: selectedProvider,
          model: selectedModel,
          reasoning_effort: clamped,
          service_tier: serviceTier
        });
      },
      applyPreset: (preset, row) => {
        const nextEffort = preset.effort ?? normEffort;
        const clamped = clampThinkingEffort(row.provider, row.model, nextEffort);
        onChange({
          provider: row.provider,
          model: row.model,
          reasoning_effort: clamped,
          service_tier: preset.serviceTier ?? (preset.fast ? "fast" : serviceTier)
        });
      },
      setOptions: (patch, row) => {
        const nextEffort = patch.effort ?? normEffort;
        const nextTier = patch.serviceTier !== void 0 ? patch.serviceTier : patch.fast !== void 0 ? patch.fast ? "fast" : "normal" : serviceTier;
        onChange({
          provider: row.provider || provider,
          model: row.model || model,
          reasoning_effort: nextEffort,
          service_tier: nextTier
        });
      }
    };
    return ctrl;
  }, [allowSpeed, isAuto, model, normEffort, onChange, provider, serviceTier]);
  return /* @__PURE__ */ jsxs("div", { className: "flex min-w-0 max-w-full flex-wrap items-center gap-1.5", children: [
    /* @__PURE__ */ jsxs(DropdownMenu, { onOpenChange: setOpen, open, children: [
      /* @__PURE__ */ jsx(DropdownMenuTrigger, { asChild: true, children: /* @__PURE__ */ jsxs(
        "button",
        {
          "aria-label": label || "Select model",
          className: "fmm-slot-trigger",
          "data-auto": isAuto ? "true" : "false",
          disabled,
          type: "button",
          children: [
            /* @__PURE__ */ jsx(Codicon, { name: isAuto ? "sparkle" : "symbol-class", size: "0.85rem" }),
            isAuto ? /* @__PURE__ */ jsx("span", { children: "Auto (inherit primary)" }) : /* @__PURE__ */ jsxs("span", { className: "fmm-mono fmm-mono-truncate", children: [
              provider,
              " \xB7 ",
              model
            ] }),
            !isAuto && normEffort ? /* @__PURE__ */ jsx(Badge, { size: "xs", variant: "muted", children: reasoningEffortLabel(normEffort) }) : null,
            !isAuto && allowSpeed && serviceTier && serviceTier !== "normal" ? /* @__PURE__ */ jsx(Badge, { size: "xs", variant: "default", children: serviceTier }) : null,
            /* @__PURE__ */ jsx(Codicon, { className: "opacity-60", name: "chevron-down", size: "0.8rem" })
          ]
        }
      ) }),
      /* @__PURE__ */ jsx(DropdownMenuContent, { align: "end", className: "fmm-catalog-popover", sideOffset: 4, children: /* @__PURE__ */ jsx(ModelMenuCloseContext.Provider, { value: closeMenu, children: /* @__PURE__ */ jsx(
        ModelCatalogMenu,
        {
          controller,
          includeMoa: false,
          ownerConnectionId,
          profile: profile || "default"
        }
      ) }) })
    ] }),
    allowAuto && !isAuto && onResetAuto ? /* @__PURE__ */ jsx(Tip, { label: "Reset to Auto (preserves timeout & operational flags)", children: /* @__PURE__ */ jsx(
      Button,
      {
        "aria-label": "Reset to Auto",
        disabled,
        onClick: onResetAuto,
        size: "icon-xs",
        type: "button",
        variant: "ghost",
        children: /* @__PURE__ */ jsx(Codicon, { name: "discard", size: "0.8rem" })
      }
    ) }) : null,
    thinkingIssues.length > 0 ? /* @__PURE__ */ jsx(Tip, { label: thinkingIssues[0].message, children: /* @__PURE__ */ jsxs(
      Button,
      {
        onClick: () => {
          const clamped = clampThinkingEffort(provider, model, normEffort);
          onChange({ provider, model, reasoning_effort: clamped, service_tier: serviceTier });
        },
        size: "xs",
        type: "button",
        variant: "destructiveOutline",
        children: [
          /* @__PURE__ */ jsx(Codicon, { name: "warning", size: "0.75rem" }),
          /* @__PURE__ */ jsxs("span", { children: [
            "Invalid ",
            normEffort,
            " \u2192 Clamp to ",
            thinkingIssues[0].suggested_effort || "default"
          ] })
        ]
      }
    ) }) : null
  ] });
}

// src-desktop/components/AuxiliaryEditor.tsx
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function AuxiliaryEditor({
  auxiliary,
  disabled = false,
  ownerConnectionId,
  profile,
  onChange
}) {
  const [expandedSlot, setExpandedSlot] = useState2(null);
  const [bulkMode, setBulkMode] = useState2(null);
  const [bulkPick, setBulkPick] = useState2({
    provider: "auto",
    model: ""
  });
  const [newPluginSlot, setNewPluginSlot] = useState2("");
  const [showAddPluginSlot, setShowAddPluginSlot] = useState2(false);
  const pluginSlots = getAuxPluginSlots(auxiliary);
  const updateSlot = (slotKey, nextSlot) => {
    onChange({ ...auxiliary, [slotKey]: nextSlot });
  };
  const applyBulkAssign = () => {
    if (!bulkMode || !bulkPick.provider || bulkPick.provider === "auto" || !bulkPick.model) {
      setBulkMode(null);
      return;
    }
    const next = deepClone(auxiliary);
    const targets = bulkMode === "side_jobs" ? SIDE_JOB_SLOTS : BUILTIN_AUX_SLOTS;
    for (const key of targets) {
      const cur = isPlainObject(next[key]) ? next[key] : defaultAuxSlot(key);
      if (bulkMode === "unpinned" && cur.provider && cur.provider !== "auto" && cur.model) {
        continue;
      }
      next[key] = {
        ...cur,
        provider: bulkPick.provider,
        model: bulkPick.model
      };
    }
    onChange(next);
    setBulkMode(null);
  };
  const resetAllToAuto = () => {
    const next = deepClone(auxiliary);
    for (const key of [...BUILTIN_AUX_SLOTS, ...pluginSlots]) {
      const cur = isPlainObject(next[key]) ? next[key] : defaultAuxSlot(key);
      next[key] = resetAuxSlotToAuto(key, cur);
    }
    onChange(next);
  };
  const addPluginSlot = () => {
    const clean = newPluginSlot.trim().replace(/[^a-zA-Z0-9_]/g, "_");
    if (!clean || clean in auxiliary) return;
    onChange({ ...auxiliary, [clean]: defaultAuxSlot(clean) });
    setNewPluginSlot("");
    setShowAddPluginSlot(false);
    setExpandedSlot(clean);
  };
  const renderSlotRow = (slotKey, isCustom = false) => {
    const slot = isPlainObject(auxiliary[slotKey]) ? auxiliary[slotKey] : defaultAuxSlot(slotKey);
    const meta = AUX_SLOT_LABELS[slotKey] ?? {
      label: slotKey,
      description: isCustom ? "Plugin-registered auxiliary task slot" : "Auxiliary task slot"
    };
    const isOpen = expandedSlot === slotKey;
    const isMoaFallbackSlot = slotKey === "moa_reference" || slotKey === "moa_aggregator";
    return /* @__PURE__ */ jsx2("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs2("div", { className: "w-full", children: [
      /* @__PURE__ */ jsx2(
        ListRow,
        {
          action: /* @__PURE__ */ jsxs2("div", { className: "flex flex-wrap items-center gap-1.5", children: [
            /* @__PURE__ */ jsx2(
              ModelSlotPicker,
              {
                allowAuto: true,
                disabled,
                label: `${meta.label} model`,
                model: slot.model || "",
                onChange: (picked) => updateSlot(slotKey, {
                  ...slot,
                  provider: picked.provider,
                  model: picked.model,
                  ...isMoaFallbackSlot ? {} : { reasoning_effort: picked.reasoning_effort ?? "" }
                }),
                onResetAuto: () => updateSlot(slotKey, resetAuxSlotToAuto(slotKey, slot)),
                ownerConnectionId,
                profile,
                provider: slot.provider || "auto",
                reasoningEffort: isMoaFallbackSlot ? "" : slot.reasoning_effort
              }
            ),
            /* @__PURE__ */ jsx2(
              Button2,
              {
                "aria-label": `Configure ${meta.label} options`,
                onClick: () => setExpandedSlot(isOpen ? null : slotKey),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx2(DisclosureCaret, { open: isOpen })
              }
            )
          ] }),
          description: meta.description,
          hint: /* @__PURE__ */ jsxs2("span", { className: "flex flex-wrap items-center gap-2", children: [
            /* @__PURE__ */ jsxs2("span", { children: [
              "auxiliary.",
              slotKey
            ] }),
            typeof slot.timeout === "number" ? /* @__PURE__ */ jsxs2("span", { children: [
              "timeout ",
              slot.timeout,
              "s"
            ] }) : null,
            slot.enabled === false ? /* @__PURE__ */ jsx2(Badge2, { size: "xs", variant: "muted", children: "disabled" }) : null
          ] }),
          title: /* @__PURE__ */ jsxs2("span", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx2("span", { children: meta.label }),
            isCustom ? /* @__PURE__ */ jsx2(Badge2, { size: "xs", variant: "outline", children: "Plugin" }) : null
          ] })
        }
      ),
      isOpen ? /* @__PURE__ */ jsxs2("div", { className: "mt-2 grid gap-3 pb-2 pl-2 sm:grid-cols-2 lg:grid-cols-3", children: [
        /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2("div", { className: "fmm-signal mb-1", children: "Base URL Override" }),
          /* @__PURE__ */ jsx2(
            Input,
            {
              disabled,
              onChange: (e) => updateSlot(slotKey, { ...slot, base_url: e.target.value }),
              placeholder: "Optional custom endpoint URL",
              value: slot.base_url ?? ""
            }
          )
        ] }),
        slotKey !== "review" ? /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2("div", { className: "fmm-signal mb-1", children: "Timeout (seconds)" }),
          /* @__PURE__ */ jsx2(
            Input,
            {
              disabled,
              min: 1,
              onChange: (e) => {
                const n = Number(e.target.value);
                updateSlot(slotKey, {
                  ...slot,
                  timeout: Number.isFinite(n) && n > 0 ? Math.trunc(n) : 120
                });
              },
              type: "number",
              value: slot.timeout ?? 120
            }
          )
        ] }) : /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2("div", { className: "fmm-signal mb-1", children: "API Mode" }),
          /* @__PURE__ */ jsxs2(
            Select,
            {
              disabled,
              onValueChange: (val) => updateSlot(slotKey, { ...slot, api_mode: val === "__default__" ? "" : val }),
              value: slot.api_mode || "__default__",
              children: [
                /* @__PURE__ */ jsx2(SelectTrigger, { children: /* @__PURE__ */ jsx2(SelectValue, { placeholder: "Default" }) }),
                /* @__PURE__ */ jsxs2(SelectContent, { children: [
                  /* @__PURE__ */ jsx2(SelectItem, { value: "__default__", children: "Default" }),
                  /* @__PURE__ */ jsx2(SelectItem, { value: "chat_completions", children: "chat_completions" }),
                  /* @__PURE__ */ jsx2(SelectItem, { value: "anthropic_messages", children: "anthropic_messages" }),
                  /* @__PURE__ */ jsx2(SelectItem, { value: "codex_responses", children: "codex_responses" })
                ] })
              ]
            }
          )
        ] }),
        slotKey === "vision" ? /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2("div", { className: "fmm-signal mb-1", children: "Download Timeout (s)" }),
          /* @__PURE__ */ jsx2(
            Input,
            {
              disabled,
              min: 1,
              onChange: (e) => updateSlot(slotKey, {
                ...slot,
                download_timeout: Math.max(1, Number(e.target.value) || 30)
              }),
              type: "number",
              value: slot.download_timeout ?? 30
            }
          )
        ] }) : null,
        slotKey === "compression" ? /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2("div", { className: "fmm-signal mb-1", children: "No-Progress Timeout (s)" }),
          /* @__PURE__ */ jsx2(
            Input,
            {
              disabled,
              min: 1,
              onChange: (e) => updateSlot(slotKey, {
                ...slot,
                no_progress_timeout: e.target.value ? Math.max(1, Number(e.target.value)) : null
              }),
              placeholder: "null (disabled)",
              type: "number",
              value: slot.no_progress_timeout ?? ""
            }
          )
        ] }) : null,
        slotKey === "title_generation" ? /* @__PURE__ */ jsxs2(Fragment, { children: [
          /* @__PURE__ */ jsxs2("div", { className: "flex items-center gap-2 pt-4", children: [
            /* @__PURE__ */ jsxs2(
              Button2,
              {
                onClick: () => updateSlot(slotKey, { ...slot, enabled: !(slot.enabled !== false) }),
                size: "xs",
                type: "button",
                variant: slot.enabled !== false ? "default" : "outline",
                children: [
                  "Enabled: ",
                  slot.enabled !== false ? "On" : "Off"
                ]
              }
            ),
            /* @__PURE__ */ jsxs2(
              Button2,
              {
                onClick: () => updateSlot(slotKey, { ...slot, prefer_fast_model: !slot.prefer_fast_model }),
                size: "xs",
                type: "button",
                variant: slot.prefer_fast_model ? "default" : "outline",
                children: [
                  "Prefer Fast: ",
                  slot.prefer_fast_model ? "On" : "Off"
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsxs2("div", { children: [
            /* @__PURE__ */ jsx2("div", { className: "fmm-signal mb-1", children: "Language" }),
            /* @__PURE__ */ jsx2(
              Input,
              {
                disabled,
                onChange: (e) => updateSlot(slotKey, { ...slot, language: e.target.value }),
                placeholder: "Auto",
                value: slot.language ?? ""
              }
            )
          ] })
        ] }) : null,
        slotKey === "background_review" ? /* @__PURE__ */ jsx2("div", { className: "flex items-center gap-2 pt-4", children: /* @__PURE__ */ jsxs2(
          Button2,
          {
            onClick: () => updateSlot(slotKey, { ...slot, enabled: !(slot.enabled !== false) }),
            size: "xs",
            type: "button",
            variant: slot.enabled !== false ? "default" : "outline",
            children: [
              "Enabled: ",
              slot.enabled !== false ? "On" : "Off"
            ]
          }
        ) }) : null,
        isCustom ? /* @__PURE__ */ jsx2("div", { className: "flex items-end", children: /* @__PURE__ */ jsx2(
          Button2,
          {
            onClick: () => {
              const next = deepClone(auxiliary);
              delete next[slotKey];
              onChange(next);
            },
            size: "xs",
            type: "button",
            variant: "destructiveOutline",
            children: "Remove Custom Slot"
          }
        ) }) : null
      ] }) : null
    ] }) }, slotKey);
  };
  return /* @__PURE__ */ jsxs2("div", { children: [
    /* @__PURE__ */ jsxs2("div", { className: "fmm-toolbar-strip", children: [
      /* @__PURE__ */ jsxs2("div", { className: "flex flex-wrap items-center gap-2", children: [
        /* @__PURE__ */ jsx2("span", { className: "fmm-signal", children: "Bulk Actions" }),
        /* @__PURE__ */ jsxs2(
          Button2,
          {
            disabled,
            onClick: () => {
              setBulkPick({ provider: "auto", model: "" });
              setBulkMode("unpinned");
            },
            size: "xs",
            type: "button",
            variant: "outline",
            children: [
              /* @__PURE__ */ jsx2(Codicon2, { name: "layers", size: "0.8rem" }),
              /* @__PURE__ */ jsx2("span", { children: "Set all unpinned slots\u2026" })
            ]
          }
        ),
        /* @__PURE__ */ jsxs2(
          Button2,
          {
            disabled,
            onClick: () => {
              setBulkPick({ provider: "auto", model: "" });
              setBulkMode("side_jobs");
            },
            size: "xs",
            type: "button",
            variant: "outline",
            children: [
              /* @__PURE__ */ jsx2(Codicon2, { name: "zap", size: "0.8rem" }),
              /* @__PURE__ */ jsx2("span", { children: "Bulk-assign side-jobs\u2026" })
            ]
          }
        )
      ] }),
      /* @__PURE__ */ jsxs2(Button2, { disabled, onClick: resetAllToAuto, size: "xs", type: "button", variant: "ghost", children: [
        /* @__PURE__ */ jsx2(Codicon2, { name: "discard", size: "0.8rem" }),
        /* @__PURE__ */ jsx2("span", { children: "Reset all to Auto" })
      ] })
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsx2("div", { className: "fmm-section-head", children: /* @__PURE__ */ jsx2("h3", { className: "fmm-section-title", children: "Global Auxiliary Settings" }) }),
      /* @__PURE__ */ jsxs2("div", { className: "fmm-flat-group", children: [
        /* @__PURE__ */ jsx2("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx2("div", { className: "w-full", children: /* @__PURE__ */ jsx2(
          ListRow,
          {
            action: /* @__PURE__ */ jsx2(
              Input,
              {
                className: "w-24",
                disabled,
                max: 6,
                min: 0,
                onChange: (e) => onChange({
                  ...auxiliary,
                  transient_retries: Math.max(0, Math.min(6, Math.trunc(Number(e.target.value) || 0)))
                }),
                type: "number",
                value: auxiliary.transient_retries ?? 2
              }
            ),
            description: "Automatic retry count for transient auxiliary provider failures (0\u20136)",
            hint: "auxiliary.transient_retries",
            title: "Transient Retries"
          }
        ) }) }),
        /* @__PURE__ */ jsx2("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx2("div", { className: "w-full", children: /* @__PURE__ */ jsx2(
          ToggleRow,
          {
            checked: Boolean(auxiliary.free_only),
            description: "Skip OpenRouter auto-fallback unless model carries :free",
            disabled,
            hint: "auxiliary.free_only",
            label: "Free-Only Auto-Fallback",
            onChange: (checked) => onChange({ ...auxiliary, free_only: checked })
          }
        ) }) }),
        /* @__PURE__ */ jsx2("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx2("div", { className: "w-full", children: /* @__PURE__ */ jsx2(
          ListRow,
          {
            action: /* @__PURE__ */ jsx2(
              Input,
              {
                className: "w-64",
                disabled,
                onChange: (e) => onChange({ ...auxiliary, openrouter_model: e.target.value }),
                placeholder: "e.g. google/gemini-3.5-flash-lite",
                value: auxiliary.openrouter_model ?? ""
              }
            ),
            description: "Optional OpenRouter fallback slug when auto-routing",
            hint: "auxiliary.openrouter_model",
            title: "OpenRouter Fallback Model"
          }
        ) }) })
      ] })
    ] }),
    AUX_CATEGORIES.map((cat) => /* @__PURE__ */ jsxs2("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs2("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsx2("h3", { className: "fmm-section-title", children: cat.label }),
        /* @__PURE__ */ jsxs2("span", { className: "fmm-signal", children: [
          cat.slots.length,
          " slots"
        ] })
      ] }),
      /* @__PURE__ */ jsx2("div", { className: "fmm-flat-group", children: cat.slots.map((slot) => renderSlotRow(slot, false)) })
    ] }, cat.id)),
    /* @__PURE__ */ jsxs2("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs2("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsx2("h3", { className: "fmm-section-title", children: "Plugin-Registered Auxiliary Tasks" }),
        /* @__PURE__ */ jsxs2(
          Button2,
          {
            disabled,
            onClick: () => setShowAddPluginSlot((v) => !v),
            size: "xs",
            type: "button",
            variant: "outline",
            children: [
              /* @__PURE__ */ jsx2(Codicon2, { name: "add", size: "0.8rem" }),
              /* @__PURE__ */ jsx2("span", { children: "Add Plugin Slot" })
            ]
          }
        )
      ] }),
      showAddPluginSlot ? /* @__PURE__ */ jsxs2("div", { className: "fmm-toolbar-strip", children: [
        /* @__PURE__ */ jsx2(
          Input,
          {
            onChange: (e) => setNewPluginSlot(e.target.value),
            placeholder: "Slot key (e.g. custom_summarizer)",
            value: newPluginSlot
          }
        ),
        /* @__PURE__ */ jsxs2("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsx2(Button2, { onClick: addPluginSlot, size: "xs", type: "button", children: "Add" }),
          /* @__PURE__ */ jsx2(Button2, { onClick: () => setShowAddPluginSlot(false), size: "xs", type: "button", variant: "ghost", children: "Cancel" })
        ] })
      ] }) : null,
      pluginSlots.length > 0 ? /* @__PURE__ */ jsx2("div", { className: "fmm-flat-group", children: pluginSlots.map((slot) => renderSlotRow(slot, true)) }) : /* @__PURE__ */ jsx2("div", { className: "fmm-flat-group", children: /* @__PURE__ */ jsx2("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx2("span", { className: "text-xs text-muted-foreground", children: "No custom plugin auxiliary slots in this pack. Slots discovered from live agents appear here automatically." }) }) })
    ] }),
    /* @__PURE__ */ jsx2(Dialog, { onOpenChange: (open) => !open && setBulkMode(null), open: bulkMode !== null, children: /* @__PURE__ */ jsxs2(DialogContent, { children: [
      /* @__PURE__ */ jsxs2(DialogHeader, { children: [
        /* @__PURE__ */ jsx2(DialogTitle, { children: bulkMode === "side_jobs" ? "Bulk-Assign Side-Jobs" : "Assign All Unpinned Auxiliary Slots" }),
        /* @__PURE__ */ jsx2(DialogDescription, { children: bulkMode === "side_jobs" ? "Updates Title Generation, Command Approval, Memory Rewrite, Group Router, and Monitor together." : "Assigns every slot currently set to Auto without touching slots you already pinned." })
      ] }),
      /* @__PURE__ */ jsx2("div", { className: "py-3", children: /* @__PURE__ */ jsx2(
        ModelSlotPicker,
        {
          allowAuto: false,
          model: bulkPick.model,
          onChange: (p) => setBulkPick({ provider: p.provider, model: p.model }),
          ownerConnectionId,
          profile,
          provider: bulkPick.provider
        }
      ) }),
      /* @__PURE__ */ jsxs2(DialogFooter, { children: [
        /* @__PURE__ */ jsx2(Button2, { onClick: () => setBulkMode(null), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx2(
          Button2,
          {
            disabled: !bulkPick.model || bulkPick.provider === "auto",
            onClick: applyBulkAssign,
            type: "button",
            children: "Apply to Slots"
          }
        )
      ] })
    ] }) })
  ] });
}

// src-desktop/components/DelegationEditor.tsx
import {
  Badge as Badge3,
  Button as Button3,
  Codicon as Codicon3,
  Dialog as Dialog2,
  DialogContent as DialogContent2,
  DialogDescription as DialogDescription2,
  DialogFooter as DialogFooter2,
  DialogHeader as DialogHeader2,
  DialogTitle as DialogTitle2,
  Input as Input2,
  ListRow as ListRow2,
  SegmentedControl,
  Select as Select2,
  SelectContent as SelectContent2,
  SelectItem as SelectItem2,
  SelectTrigger as SelectTrigger2,
  SelectValue as SelectValue2,
  ToggleRow as ToggleRow2
} from "@hermes/plugin-sdk";
import { useState as useState3 } from "react";
import { Fragment as Fragment2, jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
function DelegationEditor({
  delegation,
  disabled = false,
  ownerConnectionId,
  profile,
  availableProfiles = [],
  onChange
}) {
  const [newPresetName, setNewPresetName] = useState3("");
  const [showPresetModal, setShowPresetModal] = useState3(false);
  const [diffPreset, setDiffPreset] = useState3(null);
  const mode = delegation.backend === "model_map" || delegation.backend === "profile_routes" ? delegation.backend : "default";
  const modelMap = delegation.backends?.model_map ?? {
    default: "",
    active_preset: "",
    options: [],
    presets: []
  };
  const profileRoutes = delegation.backends?.profile_routes ?? {
    default: "",
    profiles: []
  };
  const updateModelMap = (nextMM) => {
    onChange({
      ...delegation,
      backends: {
        ...delegation.backends ?? {},
        model_map: nextMM
      }
    });
  };
  const updateProfileRoutes = (nextPR) => {
    onChange({
      ...delegation,
      backends: {
        ...delegation.backends ?? {},
        profile_routes: nextPR
      }
    });
  };
  const addRoute = () => {
    const idx = modelMap.options.length + 1;
    const routeName = `Route-${idx}`;
    const nextOption = {
      name: routeName,
      description: "Describe when the orchestrator should choose this model route.",
      provider: "openai-codex",
      model: "gpt-6.1-terra",
      reasoning_effort: "medium",
      service_tier: "normal",
      daybreak: false
    };
    updateModelMap({
      ...modelMap,
      options: [...modelMap.options, nextOption],
      default: modelMap.default || routeName
    });
  };
  const updateRoute = (idx, patch) => {
    const nextOpts = deepClone(modelMap.options);
    const prevName = nextOpts[idx].name;
    const merged = { ...nextOpts[idx], ...patch };
    if (merged.daybreak) {
      merged.provider = "openai-codex";
    }
    nextOpts[idx] = merged;
    let nextDefault = modelMap.default;
    if (patch.name && prevName === modelMap.default) {
      nextDefault = patch.name;
    }
    updateModelMap({ ...modelMap, options: nextOpts, default: nextDefault });
  };
  const removeRoute = (idx) => {
    const removed = modelMap.options[idx];
    const nextOpts = modelMap.options.filter((_, i) => i !== idx);
    const nextDefault = modelMap.default === removed?.name ? nextOpts[0]?.name ?? "" : modelMap.default;
    updateModelMap({ ...modelMap, options: nextOpts, default: nextDefault });
  };
  const saveCurrentAsPreset = () => {
    const clean = newPresetName.trim();
    if (!clean) return;
    const nextPreset = {
      name: clean,
      default: modelMap.default,
      options: deepClone(modelMap.options)
    };
    const existingIdx = modelMap.presets.findIndex((p) => p.name === clean);
    const nextPresets = deepClone(modelMap.presets);
    if (existingIdx >= 0) nextPresets[existingIdx] = nextPreset;
    else nextPresets.push(nextPreset);
    updateModelMap({ ...modelMap, presets: nextPresets, active_preset: clean });
    setNewPresetName("");
    setShowPresetModal(false);
  };
  const applyPreset = (presetName) => {
    const preset = modelMap.presets.find((p) => p.name === presetName);
    if (!preset) return;
    updateModelMap({
      ...modelMap,
      active_preset: preset.name,
      default: preset.default,
      options: deepClone(preset.options)
    });
  };
  const deletePreset = (presetName) => {
    const nextPresets = modelMap.presets.filter((p) => p.name !== presetName);
    updateModelMap({
      ...modelMap,
      presets: nextPresets,
      active_preset: modelMap.active_preset === presetName ? "" : modelMap.active_preset
    });
  };
  const addProfileRoute = (profileName = "") => {
    const candidate = profileName || availableProfiles.find((p) => !profileRoutes.profiles.some((r) => r.name === p)) || "default";
    if (profileRoutes.profiles.some((p) => p.name === candidate)) return;
    const next = [
      ...profileRoutes.profiles,
      { name: candidate, description: "Specialist agent profile for delegated tasks." }
    ];
    updateProfileRoutes({
      default: profileRoutes.default || candidate,
      profiles: next
    });
  };
  return /* @__PURE__ */ jsxs3("div", { children: [
    /* @__PURE__ */ jsxs3("div", { className: "fmm-toolbar-strip", children: [
      /* @__PURE__ */ jsxs3("div", { className: "flex flex-wrap items-center gap-3", children: [
        /* @__PURE__ */ jsx3("span", { className: "fmm-signal", children: "Delegation Backend" }),
        /* @__PURE__ */ jsx3(
          SegmentedControl,
          {
            disabled,
            onChange: (nextMode) => onChange({ ...delegation, backend: nextMode }),
            options: [
              { id: "default", label: "Default" },
              { id: "model_map", label: "Model Routes (model_map)" },
              { id: "profile_routes", label: "Profile Routes" }
            ],
            sizing: "content",
            value: mode
          }
        )
      ] }),
      mode === "model_map" || mode === "profile_routes" ? /* @__PURE__ */ jsx3(Badge3, { variant: "outline", children: "Requires advanced-delegation plugin on target" }) : null
    ] }),
    mode === "default" ? /* @__PURE__ */ jsxs3("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsx3("div", { className: "fmm-section-head", children: /* @__PURE__ */ jsx3("h3", { className: "fmm-section-title", children: "Default Subagent Model" }) }),
      /* @__PURE__ */ jsx3("div", { className: "fmm-flat-group", children: /* @__PURE__ */ jsx3("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx3("div", { className: "w-full", children: /* @__PURE__ */ jsx3(
        ListRow2,
        {
          action: /* @__PURE__ */ jsx3(
            ModelSlotPicker,
            {
              allowAuto: true,
              disabled,
              model: delegation.model || "",
              onChange: (picked) => onChange({
                ...delegation,
                provider: picked.provider === "auto" ? "" : picked.provider,
                model: picked.model,
                reasoning_effort: picked.reasoning_effort ?? ""
              }),
              onResetAuto: () => onChange({ ...delegation, provider: "", model: "", reasoning_effort: "" }),
              ownerConnectionId,
              profile,
              provider: delegation.provider || "auto",
              reasoningEffort: delegation.reasoning_effort
            }
          ),
          description: "Single fallback model used by delegate_task when backend is default (empty inherits parent)",
          hint: "delegation.provider / delegation.model",
          title: "Subagent Model"
        }
      ) }) }) })
    ] }) : null,
    mode === "model_map" ? /* @__PURE__ */ jsxs3(Fragment2, { children: [
      /* @__PURE__ */ jsxs3("div", { className: "fmm-section", children: [
        /* @__PURE__ */ jsxs3("div", { className: "fmm-section-head", children: [
          /* @__PURE__ */ jsx3("h3", { className: "fmm-section-title", children: "Delegation Route Presets" }),
          /* @__PURE__ */ jsxs3(Button3, { disabled, onClick: () => setShowPresetModal(true), size: "xs", type: "button", variant: "outline", children: [
            /* @__PURE__ */ jsx3(Codicon3, { name: "save", size: "0.8rem" }),
            /* @__PURE__ */ jsx3("span", { children: "Save Current as Preset\u2026" })
          ] })
        ] }),
        /* @__PURE__ */ jsx3("div", { className: "fmm-flat-group", children: modelMap.presets.length === 0 ? /* @__PURE__ */ jsx3("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx3("span", { className: "text-xs text-muted-foreground", children: "No saved delegation presets yet. Save your current routes as a reusable list-shaped preset." }) }) : modelMap.presets.map((preset) => {
          const isActive = modelMap.active_preset === preset.name;
          return /* @__PURE__ */ jsxs3("div", { className: "fmm-flat-row", children: [
            /* @__PURE__ */ jsx3("div", { className: "min-w-0 flex-1", children: /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx3("span", { className: "fmm-mono text-sm font-medium", children: preset.name }),
              isActive ? /* @__PURE__ */ jsx3(Badge3, { variant: "default", children: "Active" }) : null,
              /* @__PURE__ */ jsxs3(Badge3, { variant: "muted", children: [
                preset.options.length,
                " routes"
              ] }),
              preset.default ? /* @__PURE__ */ jsxs3("span", { className: "fmm-mono text-xs text-muted-foreground", children: [
                "default: ",
                preset.default
              ] }) : null
            ] }) }),
            /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-1.5", children: [
              /* @__PURE__ */ jsx3(Button3, { onClick: () => setDiffPreset(preset), size: "xs", type: "button", variant: "ghost", children: "Quick Diff" }),
              /* @__PURE__ */ jsx3(
                Button3,
                {
                  disabled,
                  onClick: () => applyPreset(preset.name),
                  size: "xs",
                  type: "button",
                  variant: isActive ? "secondary" : "outline",
                  children: isActive ? "Re-Apply" : "Load Preset"
                }
              ),
              /* @__PURE__ */ jsx3(
                Button3,
                {
                  disabled,
                  onClick: () => deletePreset(preset.name),
                  size: "icon-xs",
                  type: "button",
                  variant: "ghost",
                  children: /* @__PURE__ */ jsx3(Codicon3, { name: "trash", size: "0.8rem" })
                }
              )
            ] })
          ] }, preset.name);
        }) })
      ] }),
      /* @__PURE__ */ jsxs3("div", { className: "fmm-section", children: [
        /* @__PURE__ */ jsxs3("div", { className: "fmm-section-head", children: [
          /* @__PURE__ */ jsxs3("h3", { className: "fmm-section-title", children: [
            "Named Subagent Routes (",
            modelMap.options.length,
            ")"
          ] }),
          /* @__PURE__ */ jsxs3(Button3, { disabled, onClick: addRoute, size: "xs", type: "button", variant: "outline", children: [
            /* @__PURE__ */ jsx3(Codicon3, { name: "add", size: "0.8rem" }),
            /* @__PURE__ */ jsx3("span", { children: "Add Route" })
          ] })
        ] }),
        /* @__PURE__ */ jsx3("div", { className: "fmm-table-wrap", children: /* @__PURE__ */ jsxs3("table", { className: "fmm-table", children: [
          /* @__PURE__ */ jsx3("thead", { children: /* @__PURE__ */ jsxs3("tr", { children: [
            /* @__PURE__ */ jsx3("th", { children: "Default" }),
            /* @__PURE__ */ jsx3("th", { children: "Route & Description" }),
            /* @__PURE__ */ jsx3("th", { children: "Model & Reasoning" }),
            /* @__PURE__ */ jsx3("th", { children: "Tier / Daybreak" }),
            /* @__PURE__ */ jsx3("th", {})
          ] }) }),
          /* @__PURE__ */ jsx3("tbody", { children: modelMap.options.length === 0 ? /* @__PURE__ */ jsx3("tr", { children: /* @__PURE__ */ jsx3("td", { className: "text-xs text-muted-foreground", colSpan: 5, children: "No routes configured yet. Click Add Route to define named subagent options." }) }) : modelMap.options.map((opt, idx) => {
            const isDef = modelMap.default === opt.name;
            return /* @__PURE__ */ jsxs3("tr", { children: [
              /* @__PURE__ */ jsx3("td", { children: /* @__PURE__ */ jsx3(
                Button3,
                {
                  "aria-label": `Set ${opt.name} as default`,
                  disabled,
                  onClick: () => updateModelMap({ ...modelMap, default: opt.name }),
                  size: "icon-xs",
                  type: "button",
                  variant: isDef ? "default" : "ghost",
                  children: /* @__PURE__ */ jsx3(Codicon3, { name: isDef ? "star-full" : "star-empty", size: "0.85rem" })
                }
              ) }),
              /* @__PURE__ */ jsx3("td", { className: "fmm-detail-min-w", children: /* @__PURE__ */ jsxs3("div", { className: "flex flex-col gap-1.5", children: [
                /* @__PURE__ */ jsx3(
                  Input2,
                  {
                    className: "fmm-mono h-7 text-xs font-medium",
                    disabled,
                    onChange: (e) => updateRoute(idx, { name: e.target.value }),
                    placeholder: "Route name (e.g. Terra)",
                    value: opt.name
                  }
                ),
                /* @__PURE__ */ jsx3(
                  Input2,
                  {
                    className: "h-7 text-xs",
                    disabled,
                    onChange: (e) => updateRoute(idx, { description: e.target.value }),
                    placeholder: "Agent-facing description (required)",
                    value: opt.description
                  }
                )
              ] }) }),
              /* @__PURE__ */ jsx3("td", { children: /* @__PURE__ */ jsx3(
                ModelSlotPicker,
                {
                  allowAuto: false,
                  allowSpeed: true,
                  disabled,
                  model: opt.model,
                  onChange: (picked) => updateRoute(idx, {
                    provider: picked.provider,
                    model: picked.model,
                    reasoning_effort: picked.reasoning_effort ?? "",
                    service_tier: picked.service_tier ?? opt.service_tier
                  }),
                  ownerConnectionId,
                  profile,
                  provider: opt.provider,
                  reasoningEffort: opt.reasoning_effort,
                  serviceTier: opt.service_tier
                }
              ) }),
              /* @__PURE__ */ jsx3("td", { children: /* @__PURE__ */ jsxs3("div", { className: "flex flex-wrap items-center gap-1.5", children: [
                /* @__PURE__ */ jsxs3(
                  Select2,
                  {
                    disabled,
                    onValueChange: (v) => updateRoute(idx, { service_tier: v === "none" ? "" : v }),
                    value: opt.service_tier || "none",
                    children: [
                      /* @__PURE__ */ jsx3(SelectTrigger2, { className: "w-24", size: "sm", children: /* @__PURE__ */ jsx3(SelectValue2, { placeholder: "Tier" }) }),
                      /* @__PURE__ */ jsxs3(SelectContent2, { children: [
                        /* @__PURE__ */ jsx3(SelectItem2, { value: "none", children: "Auto tier" }),
                        /* @__PURE__ */ jsx3(SelectItem2, { value: "normal", children: "normal" }),
                        /* @__PURE__ */ jsx3(SelectItem2, { value: "fast", children: "fast" }),
                        /* @__PURE__ */ jsx3(SelectItem2, { value: "ultrafast", children: "ultrafast" })
                      ] })
                    ]
                  }
                ),
                /* @__PURE__ */ jsx3(
                  Button3,
                  {
                    disabled,
                    onClick: () => updateRoute(idx, { daybreak: !opt.daybreak }),
                    size: "xs",
                    type: "button",
                    variant: opt.daybreak ? "default" : "outline",
                    children: "Daybreak"
                  }
                )
              ] }) }),
              /* @__PURE__ */ jsx3("td", { children: /* @__PURE__ */ jsx3(
                Button3,
                {
                  "aria-label": `Remove ${opt.name}`,
                  disabled,
                  onClick: () => removeRoute(idx),
                  size: "icon-xs",
                  type: "button",
                  variant: "ghost",
                  children: /* @__PURE__ */ jsx3(Codicon3, { name: "trash", size: "0.8rem" })
                }
              ) })
            ] }, `${idx}-${opt.name}`);
          }) })
        ] }) })
      ] })
    ] }) : null,
    mode === "profile_routes" ? /* @__PURE__ */ jsxs3("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs3("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs3("h3", { className: "fmm-section-title", children: [
          "Profile Routes (",
          profileRoutes.profiles.length,
          ")"
        ] }),
        /* @__PURE__ */ jsxs3(Button3, { disabled, onClick: () => addProfileRoute(), size: "xs", type: "button", variant: "outline", children: [
          /* @__PURE__ */ jsx3(Codicon3, { name: "add", size: "0.8rem" }),
          /* @__PURE__ */ jsx3("span", { children: "Add Profile Route" })
        ] })
      ] }),
      /* @__PURE__ */ jsx3("div", { className: "fmm-flat-group", children: profileRoutes.profiles.length === 0 ? /* @__PURE__ */ jsx3("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx3("span", { className: "text-xs text-muted-foreground", children: "No profile routes defined. Every profile name referenced here is verified on each target machine during preflight." }) }) : profileRoutes.profiles.map((pr, idx) => {
        const isDef = profileRoutes.default === pr.name;
        return /* @__PURE__ */ jsxs3("div", { className: "fmm-flat-row", children: [
          /* @__PURE__ */ jsxs3("div", { className: "flex flex-1 flex-wrap items-center gap-2", children: [
            /* @__PURE__ */ jsx3(
              Button3,
              {
                disabled,
                onClick: () => updateProfileRoutes({ ...profileRoutes, default: pr.name }),
                size: "icon-xs",
                type: "button",
                variant: isDef ? "default" : "ghost",
                children: /* @__PURE__ */ jsx3(Codicon3, { name: isDef ? "star-full" : "star-empty", size: "0.8rem" })
              }
            ),
            /* @__PURE__ */ jsx3(
              Input2,
              {
                className: "fmm-mono w-40",
                disabled,
                onChange: (e) => {
                  const next = deepClone(profileRoutes.profiles);
                  next[idx].name = e.target.value;
                  updateProfileRoutes({ ...profileRoutes, profiles: next });
                },
                placeholder: "Profile name",
                value: pr.name
              }
            ),
            /* @__PURE__ */ jsx3(
              Input2,
              {
                className: "fmm-detail-min-w flex-1",
                disabled,
                onChange: (e) => {
                  const next = deepClone(profileRoutes.profiles);
                  next[idx].description = e.target.value;
                  updateProfileRoutes({ ...profileRoutes, profiles: next });
                },
                placeholder: "Description",
                value: pr.description ?? ""
              }
            )
          ] }),
          /* @__PURE__ */ jsx3(
            Button3,
            {
              disabled,
              onClick: () => updateProfileRoutes({
                ...profileRoutes,
                profiles: profileRoutes.profiles.filter((_, i) => i !== idx)
              }),
              size: "icon-xs",
              type: "button",
              variant: "ghost",
              children: /* @__PURE__ */ jsx3(Codicon3, { name: "trash", size: "0.8rem" })
            }
          )
        ] }, `${idx}-${pr.name}`);
      }) })
    ] }) : null,
    /* @__PURE__ */ jsxs3("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsx3("div", { className: "fmm-section-head", children: /* @__PURE__ */ jsx3("h3", { className: "fmm-section-title", children: "Execution Bounds" }) }),
      /* @__PURE__ */ jsxs3("div", { className: "fmm-flat-group", children: [
        /* @__PURE__ */ jsx3("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx3("div", { className: "w-full", children: /* @__PURE__ */ jsx3(
          ListRow2,
          {
            action: /* @__PURE__ */ jsx3(
              Input2,
              {
                className: "w-24",
                disabled,
                min: 1,
                onChange: (e) => onChange({
                  ...delegation,
                  max_concurrent_children: e.target.value ? Math.max(1, Number(e.target.value)) : void 0
                }),
                placeholder: "Auto",
                type: "number",
                value: delegation.max_concurrent_children ?? ""
              }
            ),
            description: "Maximum parallel subagents per turn",
            hint: "delegation.max_concurrent_children",
            title: "Max Concurrent Children"
          }
        ) }) }),
        /* @__PURE__ */ jsx3("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx3("div", { className: "w-full", children: /* @__PURE__ */ jsx3(
          ListRow2,
          {
            action: /* @__PURE__ */ jsx3(
              Input2,
              {
                className: "w-24",
                disabled,
                min: 1,
                onChange: (e) => onChange({
                  ...delegation,
                  max_iterations: e.target.value ? Math.max(1, Number(e.target.value)) : void 0
                }),
                placeholder: "Auto",
                type: "number",
                value: delegation.max_iterations ?? ""
              }
            ),
            description: "Maximum tool-call turns granted to a delegated subagent",
            hint: "delegation.max_iterations",
            title: "Max Iterations"
          }
        ) }) }),
        /* @__PURE__ */ jsx3("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx3("div", { className: "w-full", children: /* @__PURE__ */ jsx3(
          ListRow2,
          {
            action: /* @__PURE__ */ jsx3(
              Input2,
              {
                className: "w-24",
                disabled,
                min: 1,
                onChange: (e) => onChange({
                  ...delegation,
                  max_spawn_depth: e.target.value ? Math.max(1, Number(e.target.value)) : void 0
                }),
                placeholder: "Auto",
                type: "number",
                value: delegation.max_spawn_depth ?? ""
              }
            ),
            description: "Maximum nested subagent recursion depth",
            hint: "delegation.max_spawn_depth",
            title: "Max Spawn Depth"
          }
        ) }) }),
        /* @__PURE__ */ jsx3("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx3("div", { className: "w-full", children: /* @__PURE__ */ jsx3(
          ToggleRow2,
          {
            checked: delegation.inherit_mcp_toolsets !== false,
            description: "Allow child subagents to inherit parent MCP toolsets",
            disabled,
            hint: "delegation.inherit_mcp_toolsets",
            label: "Inherit MCP Toolsets",
            onChange: (checked) => onChange({ ...delegation, inherit_mcp_toolsets: checked })
          }
        ) }) })
      ] })
    ] }),
    /* @__PURE__ */ jsx3(Dialog2, { onOpenChange: setShowPresetModal, open: showPresetModal, children: /* @__PURE__ */ jsxs3(DialogContent2, { children: [
      /* @__PURE__ */ jsxs3(DialogHeader2, { children: [
        /* @__PURE__ */ jsx3(DialogTitle2, { children: "Save Delegation Preset" }),
        /* @__PURE__ */ jsx3(DialogDescription2, { children: "Stores current model_map routes and default route inside delegation.backends.model_map.presets[]." })
      ] }),
      /* @__PURE__ */ jsx3("div", { className: "py-2", children: /* @__PURE__ */ jsx3(
        Input2,
        {
          onChange: (e) => setNewPresetName(e.target.value),
          placeholder: "Preset name (e.g. fleet-prod)",
          value: newPresetName
        }
      ) }),
      /* @__PURE__ */ jsxs3(DialogFooter2, { children: [
        /* @__PURE__ */ jsx3(Button3, { onClick: () => setShowPresetModal(false), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx3(Button3, { disabled: !newPresetName.trim(), onClick: saveCurrentAsPreset, type: "button", children: "Save Preset" })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx3(Dialog2, { onOpenChange: (open) => !open && setDiffPreset(null), open: diffPreset !== null, children: /* @__PURE__ */ jsxs3(DialogContent2, { className: "max-w-2xl", children: [
      /* @__PURE__ */ jsxs3(DialogHeader2, { children: [
        /* @__PURE__ */ jsxs3(DialogTitle2, { children: [
          "Preset Comparison \xB7 ",
          diffPreset?.name
        ] }),
        /* @__PURE__ */ jsx3(DialogDescription2, { children: "Comparing saved preset routes against current live model_map routes." })
      ] }),
      diffPreset ? /* @__PURE__ */ jsxs3("div", { className: "max-h-80 overflow-y-auto py-2", children: [
        diffPreset.options.map((po) => {
          const live = modelMap.options.find((o) => o.name === po.name);
          const changed = !live || live.provider !== po.provider || live.model !== po.model || (live.reasoning_effort ?? "") !== (po.reasoning_effort ?? "");
          return /* @__PURE__ */ jsxs3("div", { className: "fmm-diff-line", children: [
            /* @__PURE__ */ jsx3("span", { className: changed ? "fmm-diff-changed" : "text-muted-foreground", children: !live ? "ADDED" : changed ? "CHANGED" : "SAME" }),
            /* @__PURE__ */ jsx3("span", { children: po.name }),
            /* @__PURE__ */ jsx3("span", { className: "truncate text-muted-foreground", children: live ? `${live.provider} \xB7 ${live.model}` : "\u2014" }),
            /* @__PURE__ */ jsxs3("span", { className: "truncate", children: [
              po.provider,
              " \xB7 ",
              po.model
            ] })
          ] }, po.name);
        }),
        modelMap.options.filter((o) => !diffPreset.options.some((po) => po.name === o.name)).map((o) => /* @__PURE__ */ jsxs3("div", { className: "fmm-diff-line", children: [
          /* @__PURE__ */ jsx3("span", { className: "fmm-diff-removed", children: "REMOVED" }),
          /* @__PURE__ */ jsx3("span", { children: o.name }),
          /* @__PURE__ */ jsxs3("span", { className: "truncate", children: [
            o.provider,
            " \xB7 ",
            o.model
          ] }),
          /* @__PURE__ */ jsx3("span", { className: "text-muted-foreground", children: "\u2014" })
        ] }, `rem-${o.name}`))
      ] }) : null,
      /* @__PURE__ */ jsx3(DialogFooter2, { children: /* @__PURE__ */ jsx3(Button3, { onClick: () => setDiffPreset(null), type: "button", variant: "outline", children: "Close" }) })
    ] }) })
  ] });
}

// src-desktop/components/DriftMatrix.tsx
import {
  AgentMark,
  Badge as Badge4,
  Button as Button4,
  Codicon as Codicon4,
  ConnectionGlyph,
  EmptyState,
  Loader,
  profileColor,
  StatusDot
} from "@hermes/plugin-sdk";
import { Fragment as Fragment3, useState as useState4 } from "react";
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
function DriftMatrix({
  pack,
  inspections,
  loading,
  onRefresh,
  onPullTargetIntoPack,
  onOpenPushForTarget
}) {
  const [expandedKey, setExpandedKey] = useState4(null);
  if (loading && inspections.length === 0) {
    return /* @__PURE__ */ jsx4(Loader, { label: "Scanning connected fleet targets\u2026" });
  }
  if (inspections.length === 0) {
    return /* @__PURE__ */ jsx4(
      EmptyState,
      {
        action: /* @__PURE__ */ jsx4(Button4, { onClick: onRefresh, size: "sm", type: "button", variant: "outline", children: "Scan Fleet" }),
        description: "No reachable machines or profiles discovered yet.",
        title: "No Fleet Targets Found"
      }
    );
  }
  return /* @__PURE__ */ jsxs4("div", { children: [
    /* @__PURE__ */ jsxs4("div", { className: "fmm-toolbar-strip", children: [
      /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx4("span", { className: "fmm-signal", children: "Live Fleet Comparison" }),
        /* @__PURE__ */ jsxs4(Badge4, { variant: "muted", children: [
          inspections.length,
          " targets"
        ] })
      ] }),
      /* @__PURE__ */ jsxs4(Button4, { disabled: loading, onClick: onRefresh, size: "xs", type: "button", variant: "outline", children: [
        /* @__PURE__ */ jsx4(Codicon4, { name: "refresh", size: "0.8rem", spinning: loading }),
        /* @__PURE__ */ jsx4("span", { children: "Refresh Fleet State" })
      ] })
    ] }),
    /* @__PURE__ */ jsx4("div", { className: "fmm-table-wrap", children: /* @__PURE__ */ jsxs4("table", { className: "fmm-table", children: [
      /* @__PURE__ */ jsx4("thead", { children: /* @__PURE__ */ jsxs4("tr", { children: [
        /* @__PURE__ */ jsx4("th", { children: "Target" }),
        /* @__PURE__ */ jsx4("th", { children: "Machine" }),
        /* @__PURE__ */ jsx4("th", { children: "Status" }),
        /* @__PURE__ */ jsx4("th", { children: "Delegation / MoA" }),
        /* @__PURE__ */ jsx4("th", { children: "Actions" })
      ] }) }),
      /* @__PURE__ */ jsx4("tbody", { children: inspections.map((insp) => {
        const t = insp.target;
        const diff = insp.ok ? buildStructuralDiff(insp.rawConfig, pack, pack.scope) : null;
        const inSync = Boolean(diff && diff.total_changes === 0);
        const isOpen = expandedKey === t.key;
        const fallbackSwatch = profileColor(t.targetProfile);
        return /* @__PURE__ */ jsxs4(Fragment3, { children: [
          /* @__PURE__ */ jsxs4("tr", { children: [
            /* @__PURE__ */ jsx4("td", { children: /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-2.5", children: [
              /* @__PURE__ */ jsx4(
                AgentMark,
                {
                  connectionId: t.connectionId,
                  fallback: /* @__PURE__ */ jsx4(
                    "span",
                    {
                      className: "inline-block size-5 rounded-full",
                      style: { background: fallbackSwatch || "var(--portal-surface-brand)" }
                    }
                  ),
                  profile: t.targetProfile,
                  size: 22
                }
              ),
              /* @__PURE__ */ jsxs4("div", { className: "min-w-0", children: [
                /* @__PURE__ */ jsx4("div", { className: "fmm-mono truncate text-xs font-medium", children: t.handle }),
                /* @__PURE__ */ jsxs4("div", { className: "fmm-meta-caption truncate", children: [
                  t.displayName,
                  t.primaryModel ? ` \xB7 ${t.primaryModel}` : ""
                ] })
              ] })
            ] }) }),
            /* @__PURE__ */ jsx4("td", { children: /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-1.5 text-xs text-muted-foreground", children: [
              /* @__PURE__ */ jsx4(ConnectionGlyph, { connection: { kind: t.connectionKind } }),
              /* @__PURE__ */ jsx4("span", { children: t.connectionLabel })
            ] }) }),
            /* @__PURE__ */ jsx4("td", { children: !insp.ok ? /* @__PURE__ */ jsxs4("span", { className: "inline-flex items-center gap-1.5 text-xs", children: [
              /* @__PURE__ */ jsx4(StatusDot, { tone: "bad" }),
              /* @__PURE__ */ jsx4("span", { children: "Offline" })
            ] }) : inSync ? /* @__PURE__ */ jsxs4("span", { className: "inline-flex items-center gap-1.5 text-xs", children: [
              /* @__PURE__ */ jsx4(StatusDot, { tone: "good" }),
              /* @__PURE__ */ jsx4("span", { children: "In Sync" })
            ] }) : /* @__PURE__ */ jsxs4(
              "button",
              {
                className: "inline-flex cursor-pointer items-center gap-1.5 text-xs underline-offset-4 hover:underline",
                onClick: () => setExpandedKey(isOpen ? null : t.key),
                type: "button",
                children: [
                  /* @__PURE__ */ jsx4(StatusDot, { tone: "warn" }),
                  /* @__PURE__ */ jsxs4("span", { children: [
                    diff?.total_changes ?? 0,
                    " diffs"
                  ] })
                ]
              }
            ) }),
            /* @__PURE__ */ jsx4("td", { children: insp.ok ? /* @__PURE__ */ jsxs4("div", { className: "flex flex-wrap items-center gap-1", children: [
              /* @__PURE__ */ jsx4(Badge4, { size: "xs", variant: "outline", children: insp.normalizedDelegation.backend }),
              /* @__PURE__ */ jsxs4(Badge4, { size: "xs", variant: "muted", children: [
                "MoA: ",
                insp.normalizedMoa.default_preset
              ] }),
              /* @__PURE__ */ jsxs4(Badge4, { size: "xs", variant: "muted", children: [
                "Tier ",
                insp.tier
              ] })
            ] }) : /* @__PURE__ */ jsx4("span", { className: "text-xs text-muted-foreground", children: insp.error }) }),
            /* @__PURE__ */ jsx4("td", { children: /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-1.5", children: [
              insp.ok && !inSync ? /* @__PURE__ */ jsx4(
                Button4,
                {
                  onClick: () => setExpandedKey(isOpen ? null : t.key),
                  size: "xs",
                  type: "button",
                  variant: "ghost",
                  children: isOpen ? "Hide Diff" : "Inspect Diff"
                }
              ) : null,
              insp.ok ? /* @__PURE__ */ jsx4(
                Button4,
                {
                  onClick: () => onPullTargetIntoPack(insp),
                  size: "xs",
                  type: "button",
                  variant: "outline",
                  children: "Pull into Pack"
                }
              ) : null,
              insp.ok && !inSync ? /* @__PURE__ */ jsx4(
                Button4,
                {
                  onClick: () => onOpenPushForTarget(t.key),
                  size: "xs",
                  type: "button",
                  variant: "default",
                  children: "Sync"
                }
              ) : null
            ] }) })
          ] }),
          isOpen && diff ? /* @__PURE__ */ jsx4("tr", { children: /* @__PURE__ */ jsx4("td", { colSpan: 5, children: /* @__PURE__ */ jsx4("div", { className: "py-1", children: [...diff.added, ...diff.changed, ...diff.removed].slice(0, 40).map((d, idx) => /* @__PURE__ */ jsxs4("div", { className: "fmm-diff-line", children: [
            /* @__PURE__ */ jsx4(
              "span",
              {
                className: d.kind === "added" ? "fmm-diff-added" : d.kind === "removed" ? "fmm-diff-removed" : "fmm-diff-changed",
                children: d.kind.toUpperCase()
              }
            ),
            /* @__PURE__ */ jsx4("span", { className: "truncate", children: d.path }),
            /* @__PURE__ */ jsx4("span", { className: "truncate text-muted-foreground", children: d.before === void 0 ? "\u2014" : JSON.stringify(d.before) }),
            /* @__PURE__ */ jsx4("span", { className: "truncate", children: d.after === void 0 ? "\u2014" : JSON.stringify(d.after) })
          ] }, `${d.path}-${idx}`)) }) }) }, `${t.key}-diff`) : null
        ] }, t.key);
      }) })
    ] }) })
  ] });
}

// src-desktop/components/MoaEditor.tsx
import {
  Badge as Badge5,
  Button as Button5,
  Codicon as Codicon5,
  Dialog as Dialog3,
  DialogContent as DialogContent3,
  DialogDescription as DialogDescription3,
  DialogFooter as DialogFooter3,
  DialogHeader as DialogHeader3,
  DialogTitle as DialogTitle3,
  Input as Input3,
  ListRow as ListRow3,
  SegmentedControl as SegmentedControl2,
  Select as Select3,
  SelectContent as SelectContent3,
  SelectItem as SelectItem3,
  SelectTrigger as SelectTrigger3,
  SelectValue as SelectValue3,
  Switch,
  ToggleRow as ToggleRow3
} from "@hermes/plugin-sdk";
import { useState as useState5 } from "react";
import { jsx as jsx5, jsxs as jsxs5 } from "react/jsx-runtime";
function MoaEditor({
  moa,
  disabled = false,
  ownerConnectionId,
  profile,
  onChange
}) {
  const presetNames = Object.keys(moa.presets);
  const [selectedName, setSelectedName] = useState5(moa.default_preset || presetNames[0] || "default");
  const [newPresetOpen, setNewPresetOpen] = useState5(false);
  const [newPresetName, setNewPresetName] = useState5("");
  const activeName = presetNames.includes(selectedName) ? selectedName : moa.default_preset && presetNames.includes(moa.default_preset) ? moa.default_preset : presetNames[0];
  const currentPreset = moa.presets[activeName] ?? defaultMoaPreset();
  const updatePreset = (patch) => {
    const nextPresets = deepClone(moa.presets);
    nextPresets[activeName] = { ...currentPreset, ...patch };
    onChange({ ...moa, presets: nextPresets });
  };
  const createPreset = () => {
    const clean = newPresetName.trim();
    if (!clean || clean in moa.presets) return;
    const nextPresets = deepClone(moa.presets);
    nextPresets[clean] = deepClone(currentPreset);
    onChange({ ...moa, presets: nextPresets });
    setSelectedName(clean);
    setNewPresetName("");
    setNewPresetOpen(false);
  };
  const deletePreset = (name) => {
    if (presetNames.length <= 1) return;
    const nextPresets = deepClone(moa.presets);
    delete nextPresets[name];
    const remaining = Object.keys(nextPresets);
    const nextDefault = moa.default_preset === name ? remaining[0] : moa.default_preset;
    const nextActive = moa.active_preset === name ? "" : moa.active_preset;
    onChange({
      ...moa,
      default_preset: nextDefault,
      active_preset: nextActive,
      presets: nextPresets
    });
    setSelectedName(nextDefault);
  };
  const addAdvisor = () => {
    const nextRefs = [
      ...currentPreset.reference_models,
      { provider: "openai-codex", model: "gpt-6.1-sol", reasoning_effort: "medium", enabled: true }
    ];
    updatePreset({ reference_models: nextRefs });
  };
  const updateAdvisor = (idx, patch) => {
    const nextRefs = deepClone(currentPreset.reference_models);
    nextRefs[idx] = { ...nextRefs[idx], ...patch };
    updatePreset({ reference_models: nextRefs });
  };
  const removeAdvisor = (idx) => {
    if (currentPreset.reference_models.length <= 1) return;
    updatePreset({ reference_models: currentPreset.reference_models.filter((_, i) => i !== idx) });
  };
  const fanoutRaw = currentPreset.fanout || "user_turn";
  const fanoutMode = fanoutRaw.startsWith("every_n:") ? "every_n" : fanoutRaw;
  const fanoutN = fanoutRaw.startsWith("every_n:") ? Math.max(2, Number(fanoutRaw.slice(8)) || 2) : 2;
  return /* @__PURE__ */ jsxs5("div", { children: [
    /* @__PURE__ */ jsxs5("div", { className: "fmm-toolbar-strip", children: [
      /* @__PURE__ */ jsxs5("div", { className: "flex flex-wrap items-center gap-1.5", children: [
        /* @__PURE__ */ jsx5("span", { className: "fmm-signal mr-1", children: "MoA Presets" }),
        presetNames.map((name) => {
          const isSel = name === activeName;
          const isDef = moa.default_preset === name;
          return /* @__PURE__ */ jsxs5(
            "button",
            {
              className: "fmm-scope-chip",
              "data-active": isSel ? "true" : "false",
              onClick: () => setSelectedName(name),
              type: "button",
              children: [
                /* @__PURE__ */ jsx5("span", { className: "fmm-mono", children: name }),
                isDef ? /* @__PURE__ */ jsx5(Badge5, { size: "xs", variant: "default", children: "Default" }) : null,
                !moa.presets[name]?.enabled ? /* @__PURE__ */ jsx5(Badge5, { size: "xs", variant: "muted", children: "Off" }) : null
              ]
            },
            name
          );
        })
      ] }),
      /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-1.5", children: [
        /* @__PURE__ */ jsxs5(Button5, { disabled, onClick: () => setNewPresetOpen(true), size: "xs", type: "button", variant: "outline", children: [
          /* @__PURE__ */ jsx5(Codicon5, { name: "add", size: "0.8rem" }),
          /* @__PURE__ */ jsx5("span", { children: "New Preset" })
        ] }),
        presetNames.length > 1 ? /* @__PURE__ */ jsx5(
          Button5,
          {
            disabled,
            onClick: () => deletePreset(activeName),
            size: "xs",
            type: "button",
            variant: "ghost",
            children: /* @__PURE__ */ jsx5(Codicon5, { name: "trash", size: "0.8rem" })
          }
        ) : null
      ] })
    ] }),
    /* @__PURE__ */ jsxs5("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs5("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs5("h3", { className: "fmm-section-title", children: [
          "Preset \xB7 ",
          activeName
        ] }),
        /* @__PURE__ */ jsx5("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ jsx5(
          Button5,
          {
            disabled: disabled || moa.default_preset === activeName,
            onClick: () => onChange({ ...moa, default_preset: activeName }),
            size: "xs",
            type: "button",
            variant: moa.default_preset === activeName ? "secondary" : "outline",
            children: moa.default_preset === activeName ? "Default Preset" : "Set as Default"
          }
        ) })
      ] }),
      /* @__PURE__ */ jsxs5("div", { className: "fmm-flat-group", children: [
        /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "w-full", children: /* @__PURE__ */ jsx5(
          ToggleRow3,
          {
            checked: currentPreset.enabled !== false,
            description: "Allow this preset to be invoked when selected",
            disabled,
            hint: `moa.presets.${activeName}.enabled`,
            label: "Preset Enabled",
            onChange: (checked) => updatePreset({ enabled: checked })
          }
        ) }) }),
        /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "w-full", children: /* @__PURE__ */ jsx5(
          ListRow3,
          {
            action: /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx5(
                SegmentedControl2,
                {
                  disabled,
                  onChange: (mode) => updatePreset({
                    fanout: mode === "every_n" ? `every_n:${fanoutN}` : mode
                  }),
                  options: [
                    { id: "user_turn", label: "Once per user turn" },
                    { id: "every_n", label: "Every Nth iteration" },
                    { id: "per_iteration", label: "Every iteration" }
                  ],
                  sizing: "content",
                  value: fanoutMode
                }
              ),
              fanoutMode === "every_n" ? /* @__PURE__ */ jsx5(
                Input3,
                {
                  className: "w-16",
                  disabled,
                  min: 2,
                  onChange: (e) => updatePreset({
                    fanout: `every_n:${Math.max(2, Math.trunc(Number(e.target.value) || 2))}`
                  }),
                  type: "number",
                  value: fanoutN
                }
              ) : null
            ] }),
            description: "How frequently advisor fan-out runs during multi-step tool loops",
            hint: `moa.presets.${activeName}.fanout`,
            title: "Fan-Out Cadence"
          }
        ) }) }),
        /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "w-full", children: /* @__PURE__ */ jsx5(
          ListRow3,
          {
            action: /* @__PURE__ */ jsx5(
              SegmentedControl2,
              {
                disabled,
                onChange: (val) => onChange({ ...moa, privacy_filter: val === "off" ? "" : val }),
                options: [
                  { id: "off", label: "Off" },
                  { id: "display", label: "Display" },
                  { id: "full", label: "Full" }
                ],
                sizing: "content",
                value: moa.privacy_filter || "off"
              }
            ),
            description: "Redact PII / secrets before sending prompts to external MoA advisors",
            hint: "moa.privacy_filter",
            title: "Privacy Filter (Global)"
          }
        ) }) }),
        /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "w-full", children: /* @__PURE__ */ jsx5(
          ListRow3,
          {
            action: /* @__PURE__ */ jsxs5("div", { className: "flex flex-wrap items-center gap-2", children: [
              /* @__PURE__ */ jsxs5(
                Select3,
                {
                  disabled,
                  onValueChange: (val) => updatePreset({ degraded_reference_policy: val }),
                  value: currentPreset.degraded_reference_policy ?? "loud",
                  children: [
                    /* @__PURE__ */ jsx5(SelectTrigger3, { className: "w-36", size: "sm", children: /* @__PURE__ */ jsx5(SelectValue3, {}) }),
                    /* @__PURE__ */ jsxs5(SelectContent3, { children: [
                      /* @__PURE__ */ jsx5(SelectItem3, { value: "loud", children: "Loud (warn)" }),
                      /* @__PURE__ */ jsx5(SelectItem3, { value: "silent", children: "Silent (skip)" })
                    ] })
                  ]
                }
              ),
              /* @__PURE__ */ jsx5(
                Input3,
                {
                  className: "w-28",
                  disabled,
                  min: 1,
                  onChange: (e) => updatePreset({
                    reference_timeout: e.target.value ? Math.max(1, Number(e.target.value)) : null
                  }),
                  placeholder: "Timeout (s)",
                  type: "number",
                  value: currentPreset.reference_timeout ?? ""
                }
              )
            ] }),
            description: "Policy and timeout when a reference advisor fails or times out",
            hint: "degraded_reference_policy \xB7 reference_timeout",
            title: "Degraded Advisor Policy & Timeout"
          }
        ) }) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs5("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs5("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs5("h3", { className: "fmm-section-title", children: [
          "1 \xB7 Reference Advisors (",
          currentPreset.reference_models.length,
          ")"
        ] }),
        /* @__PURE__ */ jsxs5(Button5, { disabled, onClick: addAdvisor, size: "xs", type: "button", variant: "outline", children: [
          /* @__PURE__ */ jsx5(Codicon5, { name: "add", size: "0.8rem" }),
          /* @__PURE__ */ jsx5("span", { children: "Add Advisor" })
        ] })
      ] }),
      /* @__PURE__ */ jsx5("div", { className: "fmm-flat-group", children: currentPreset.reference_models.map((ref, idx) => {
        const recursiveErr = ref.provider.trim().toLowerCase() === "moa";
        return /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs5("div", { className: "flex flex-1 flex-wrap items-center justify-between gap-3", children: [
          /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-3", children: [
            /* @__PURE__ */ jsx5(
              Switch,
              {
                "aria-label": `Enable advisor ${idx + 1}`,
                checked: ref.enabled !== false,
                disabled,
                onCheckedChange: (checked) => updateAdvisor(idx, { enabled: checked })
              }
            ),
            /* @__PURE__ */ jsxs5("div", { children: [
              /* @__PURE__ */ jsxs5("div", { className: "text-sm font-medium", children: [
                "Advisor #",
                idx + 1
              ] }),
              recursiveErr ? /* @__PURE__ */ jsx5("div", { className: "text-xs text-destructive", children: 'Recursive MoA forbidden: provider cannot be "moa".' }) : /* @__PURE__ */ jsxs5("div", { className: "fmm-mono text-xs text-muted-foreground", children: [
                ref.provider || "unset",
                " \xB7 ",
                ref.model || "unset"
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx5(
              ModelSlotPicker,
              {
                allowAuto: false,
                disabled,
                model: ref.model,
                onChange: (picked) => updateAdvisor(idx, {
                  provider: picked.provider,
                  model: picked.model,
                  reasoning_effort: picked.reasoning_effort ?? ""
                }),
                ownerConnectionId,
                profile,
                provider: ref.provider,
                reasoningEffort: ref.reasoning_effort
              }
            ),
            currentPreset.reference_models.length > 1 ? /* @__PURE__ */ jsx5(
              Button5,
              {
                disabled,
                onClick: () => removeAdvisor(idx),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx5(Codicon5, { name: "trash", size: "0.8rem" })
              }
            ) : null
          ] })
        ] }) }, idx);
      }) }),
      /* @__PURE__ */ jsxs5("div", { className: "fmm-flow-connector", children: [
        /* @__PURE__ */ jsx5("span", { className: "fmm-flow-line" }),
        /* @__PURE__ */ jsx5(Codicon5, { name: "arrow-down", size: "0.85rem" }),
        /* @__PURE__ */ jsx5("span", { children: "Synthesized by Aggregator" })
      ] }),
      /* @__PURE__ */ jsx5("div", { className: "fmm-section-head", children: /* @__PURE__ */ jsx5("h3", { className: "fmm-section-title", children: "2 \xB7 Aggregator Model" }) }),
      /* @__PURE__ */ jsx5("div", { className: "fmm-flat-group", children: /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "w-full", children: /* @__PURE__ */ jsx5(
        ListRow3,
        {
          action: /* @__PURE__ */ jsx5(
            ModelSlotPicker,
            {
              allowAuto: false,
              disabled,
              model: currentPreset.aggregator.model,
              onChange: (picked) => updatePreset({
                aggregator: {
                  provider: picked.provider,
                  model: picked.model,
                  reasoning_effort: picked.reasoning_effort ?? ""
                }
              }),
              ownerConnectionId,
              profile,
              provider: currentPreset.aggregator.provider,
              reasoningEffort: currentPreset.aggregator.reasoning_effort
            }
          ),
          description: currentPreset.aggregator.provider.trim().toLowerCase() === "moa" ? 'Recursive MoA forbidden: aggregator provider cannot be "moa".' : "Merges advisor responses into the final reply",
          hint: `moa.presets.${activeName}.aggregator`,
          title: "Final Aggregator"
        }
      ) }) }) })
    ] }),
    /* @__PURE__ */ jsx5(Dialog3, { onOpenChange: setNewPresetOpen, open: newPresetOpen, children: /* @__PURE__ */ jsxs5(DialogContent3, { children: [
      /* @__PURE__ */ jsxs5(DialogHeader3, { children: [
        /* @__PURE__ */ jsx5(DialogTitle3, { children: "New MoA Preset" }),
        /* @__PURE__ */ jsx5(DialogDescription3, { children: "Clones the current advisor and aggregator layout into a new key under moa.presets." })
      ] }),
      /* @__PURE__ */ jsx5("div", { className: "py-2", children: /* @__PURE__ */ jsx5(
        Input3,
        {
          onChange: (e) => setNewPresetName(e.target.value),
          placeholder: "e.g. Security, Business Reviews, Vision",
          value: newPresetName
        }
      ) }),
      /* @__PURE__ */ jsxs5(DialogFooter3, { children: [
        /* @__PURE__ */ jsx5(Button5, { onClick: () => setNewPresetOpen(false), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx5(
          Button5,
          {
            disabled: !newPresetName.trim() || newPresetName.trim() in moa.presets,
            onClick: createPreset,
            type: "button",
            children: "Create Preset"
          }
        )
      ] })
    ] }) })
  ] });
}

// src-desktop/components/PushDrawer.tsx
import {
  AgentOrb,
  Badge as Badge6,
  Button as Button6,
  Checkbox,
  Codicon as Codicon6,
  ConnectionGlyph as ConnectionGlyph2,
  CopyButton,
  Dialog as Dialog4,
  DialogContent as DialogContent4,
  DialogDescription as DialogDescription4,
  DialogFooter as DialogFooter4,
  DialogHeader as DialogHeader4,
  DialogTitle as DialogTitle4,
  DisclosureCaret as DisclosureCaret2,
  Input as Input4,
  randomUuid as randomUuid2,
  ScrollArea,
  Select as Select4,
  SelectContent as SelectContent4,
  SelectItem as SelectItem4,
  SelectTrigger as SelectTrigger4,
  SelectValue as SelectValue4,
  StatusDot as StatusDot2,
  usePluginI18n
} from "@hermes/plugin-sdk";
import { useEffect, useMemo as useMemo2, useState as useState6 } from "react";
import { jsx as jsx6, jsxs as jsxs6 } from "react/jsx-runtime";
function defaultDecision(selected) {
  return {
    selected,
    skipPlanes: {},
    keepDefaultDelegation: false,
    providerRemap: {}
  };
}
function PushDrawer({
  ctx,
  open,
  onOpenChange,
  pack,
  inspections,
  initialSelectedKeys,
  onRefreshFleet,
  onPushCompleted
}) {
  const t = usePluginI18n("fleet-model-matrix");
  const [decisions, setDecisions] = useState6({});
  const [expandedDiffs, setExpandedDiffs] = useState6({});
  const [groups, setGroups] = useState6(() => loadTargetGroups(ctx));
  const [newGroupName, setNewGroupName] = useState6("");
  const [running, setRunning] = useState6(false);
  const [outcomes, setOutcomes] = useState6({});
  useEffect(() => {
    if (!open) return;
    const next = {};
    for (const insp of inspections) {
      const preselected = initialSelectedKeys ? initialSelectedKeys.includes(insp.target.key) : insp.ok;
      next[insp.target.key] = defaultDecision(preselected && insp.ok);
    }
    setDecisions(next);
    setOutcomes({});
  }, [open, inspections, initialSelectedKeys]);
  const groupedByMachine = useMemo2(() => {
    const map = /* @__PURE__ */ new Map();
    for (const insp of inspections) {
      const tInfo = insp.target;
      const existing = map.get(tInfo.connectionId) ?? {
        connectionId: tInfo.connectionId,
        label: tInfo.connectionLabel,
        kind: tInfo.connectionKind,
        items: []
      };
      existing.items.push(insp);
      map.set(tInfo.connectionId, existing);
    }
    return [...map.values()];
  }, [inspections]);
  const profilesByMachine = useMemo2(() => {
    const map = /* @__PURE__ */ new Map();
    for (const grp of groupedByMachine) {
      map.set(
        grp.connectionId,
        grp.items.map((i) => i.target.targetProfile)
      );
    }
    return map;
  }, [groupedByMachine]);
  const preflightMap = useMemo2(() => {
    const map = /* @__PURE__ */ new Map();
    for (const insp of inspections) {
      const dec = decisions[insp.target.key] ?? defaultDecision(false);
      const machineProfiles = profilesByMachine.get(insp.target.connectionId) ?? [];
      map.set(insp.target.key, evaluateTargetPreflight(insp, pack, machineProfiles, dec));
    }
    return map;
  }, [decisions, inspections, pack, profilesByMachine]);
  const selectedCount = Object.values(decisions).filter((d) => d.selected).length;
  const toggleTarget = (key, checked) => {
    setDecisions((prev) => ({
      ...prev,
      [key]: { ...prev[key] ?? defaultDecision(false), selected: checked }
    }));
  };
  const toggleMachineAll = (connectionId, checked) => {
    const grp = groupedByMachine.find((g) => g.connectionId === connectionId);
    if (!grp) return;
    setDecisions((prev) => {
      const next = { ...prev };
      for (const item of grp.items) {
        if (!item.ok && checked) continue;
        next[item.target.key] = { ...next[item.target.key] ?? defaultDecision(false), selected: checked };
      }
      return next;
    });
  };
  const saveGroup = () => {
    const name = newGroupName.trim();
    if (!name) return;
    const targetKeys = Object.entries(decisions).filter(([, d]) => d.selected).map(([k]) => k);
    if (targetKeys.length === 0) return;
    const nextGroup = { id: randomUuid2(), name, targetKeys };
    const next = [...groups.filter((g) => g.name !== name), nextGroup];
    setGroups(next);
    saveTargetGroups(ctx, next);
    setNewGroupName("");
  };
  const applyGroup = (groupId) => {
    const grp = groups.find((g) => g.id === groupId);
    if (!grp) return;
    setDecisions((prev) => {
      const next = { ...prev };
      for (const insp of inspections) {
        next[insp.target.key] = {
          ...next[insp.target.key] ?? defaultDecision(false),
          selected: insp.ok && grp.targetKeys.includes(insp.target.key)
        };
      }
      return next;
    });
  };
  const executePush = async () => {
    setRunning(true);
    setOutcomes({});
    try {
      await pushPackToFleet(ctx, inspections, pack, decisions, (outcome) => {
        setOutcomes((prev) => ({ ...prev, [outcome.targetKey]: outcome }));
      });
      onPushCompleted();
    } finally {
      setRunning(false);
    }
  };
  const outcomeList = Object.values(outcomes);
  return /* @__PURE__ */ jsx6(Dialog4, { onOpenChange, open, children: /* @__PURE__ */ jsxs6(DialogContent4, { className: "fmm-dialog-wide", children: [
    /* @__PURE__ */ jsxs6(DialogHeader4, { children: [
      /* @__PURE__ */ jsx6(DialogTitle4, { children: t("push.title") }),
      /* @__PURE__ */ jsxs6(DialogDescription4, { children: [
        pack.title,
        " \xB7 ",
        t("push.subtitle")
      ] })
    ] }),
    /* @__PURE__ */ jsxs6(ScrollArea, { className: "fmm-push-scroll", children: [
      /* @__PURE__ */ jsxs6("div", { className: "fmm-toolbar-strip", children: [
        /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-center gap-2", children: [
          /* @__PURE__ */ jsx6("span", { className: "fmm-signal", children: t("push.groupsLabel") }),
          groups.length > 0 ? /* @__PURE__ */ jsxs6(Select4, { onValueChange: applyGroup, children: [
            /* @__PURE__ */ jsx6(SelectTrigger4, { className: "w-48", size: "sm", children: /* @__PURE__ */ jsx6(SelectValue4, { placeholder: "Load saved target group\u2026" }) }),
            /* @__PURE__ */ jsx6(SelectContent4, { children: groups.map((g) => /* @__PURE__ */ jsxs6(SelectItem4, { value: g.id, children: [
              g.name,
              " (",
              g.targetKeys.length,
              ")"
            ] }, g.id)) })
          ] }) : /* @__PURE__ */ jsx6("span", { className: "text-xs text-muted-foreground", children: "No saved target groups yet" })
        ] }),
        /* @__PURE__ */ jsxs6("div", { className: "flex items-center gap-1.5", children: [
          /* @__PURE__ */ jsx6(
            Input4,
            {
              className: "h-7 w-40 text-xs",
              onChange: (e) => setNewGroupName(e.target.value),
              placeholder: "Group name\u2026",
              value: newGroupName
            }
          ),
          /* @__PURE__ */ jsx6(Button6, { disabled: !newGroupName.trim() || selectedCount === 0, onClick: saveGroup, size: "xs", type: "button", variant: "outline", children: t("push.saveGroupBtn") })
        ] })
      ] }),
      /* @__PURE__ */ jsxs6("div", { className: "fmm-section", children: [
        /* @__PURE__ */ jsxs6("div", { className: "fmm-section-head", children: [
          /* @__PURE__ */ jsxs6("h3", { className: "fmm-section-title", children: [
            t("push.targetsHeading"),
            " (",
            selectedCount,
            " selected)"
          ] }),
          /* @__PURE__ */ jsxs6(Button6, { disabled: running, onClick: onRefreshFleet, size: "xs", type: "button", variant: "ghost", children: [
            /* @__PURE__ */ jsx6(Codicon6, { name: "refresh", size: "0.8rem" }),
            /* @__PURE__ */ jsx6("span", { children: "Re-run Preflight" })
          ] })
        ] }),
        groupedByMachine.map((machine) => {
          const selectableInMachine = machine.items.filter((i) => i.ok);
          const selectedInMachine = selectableInMachine.filter((i) => decisions[i.target.key]?.selected);
          const allChecked = selectableInMachine.length > 0 && selectedInMachine.length === selectableInMachine.length;
          const someChecked = selectedInMachine.length > 0 && selectedInMachine.length < selectableInMachine.length;
          return /* @__PURE__ */ jsxs6("div", { className: "mb-4", children: [
            /* @__PURE__ */ jsxs6("div", { className: "mb-1.5 flex items-center justify-between px-1", children: [
              /* @__PURE__ */ jsxs6("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ jsx6(
                  Checkbox,
                  {
                    "aria-label": `Select all on ${machine.label}`,
                    checked: allChecked ? true : someChecked ? "indeterminate" : false,
                    disabled: running || selectableInMachine.length === 0,
                    onCheckedChange: (v) => toggleMachineAll(machine.connectionId, v === true)
                  }
                ),
                /* @__PURE__ */ jsx6(ConnectionGlyph2, { connection: { kind: machine.kind } }),
                /* @__PURE__ */ jsx6("span", { className: "text-sm font-medium", children: machine.label }),
                /* @__PURE__ */ jsxs6("span", { className: "fmm-mono text-xs text-muted-foreground", children: [
                  "(",
                  machine.kind,
                  ")"
                ] })
              ] }),
              /* @__PURE__ */ jsxs6("span", { className: "fmm-signal", children: [
                selectedInMachine.length,
                "/",
                machine.items.length
              ] })
            ] }),
            /* @__PURE__ */ jsx6("div", { className: "fmm-flat-group", children: machine.items.map((insp) => {
              const tInfo = insp.target;
              const dec = decisions[tInfo.key] ?? defaultDecision(false);
              const issues = preflightMap.get(tInfo.key) ?? [];
              const { pack: effPack, effectiveScope } = computeTargetPackView(pack, dec);
              const diff = insp.ok ? buildStructuralDiff(insp.rawConfig, effPack, effectiveScope) : null;
              const diffOpen = Boolean(expandedDiffs[tInfo.key]);
              const outcome = outcomes[tInfo.key];
              return /* @__PURE__ */ jsx6("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs6("div", { className: "w-full", children: [
                /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [
                  /* @__PURE__ */ jsxs6("div", { className: "flex min-w-0 items-center gap-2.5", children: [
                    /* @__PURE__ */ jsx6(
                      Checkbox,
                      {
                        checked: dec.selected,
                        disabled: running || !insp.ok,
                        onCheckedChange: (v) => toggleTarget(tInfo.key, v === true)
                      }
                    ),
                    /* @__PURE__ */ jsx6(AgentOrb, { connectionId: tInfo.connectionId, profile: tInfo.targetProfile, size: 22 }),
                    /* @__PURE__ */ jsxs6("div", { className: "min-w-0", children: [
                      /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-center gap-2", children: [
                        /* @__PURE__ */ jsx6("span", { className: "fmm-mono text-xs font-medium", children: tInfo.handle }),
                        tInfo.primaryModel ? /* @__PURE__ */ jsx6("span", { className: "fmm-mono fmm-meta-caption", children: tInfo.primaryModel }) : null,
                        /* @__PURE__ */ jsx6(Badge6, { size: "xs", variant: insp.tier === "A" ? "default" : "muted", children: insp.tier === "A" ? t("push.tierABadge") : t("push.tierBBadge") })
                      ] }),
                      insp.ok ? /* @__PURE__ */ jsxs6("div", { className: "fmm-mono fmm-meta-micro", children: [
                        "mtime ",
                        insp.mtime,
                        " \xB7 ",
                        diff?.total_changes ?? 0,
                        " structural change(s)"
                      ] }) : /* @__PURE__ */ jsx6("div", { className: "text-xs text-destructive", children: insp.error })
                    ] })
                  ] }),
                  /* @__PURE__ */ jsxs6("div", { className: "flex items-center gap-2", children: [
                    outcome ? /* @__PURE__ */ jsxs6(
                      Badge6,
                      {
                        variant: outcome.status === "verified" ? "success" : outcome.status === "conflict" ? "warn" : outcome.status === "error" ? "destructive" : "muted",
                        children: [
                          /* @__PURE__ */ jsx6(
                            StatusDot2,
                            {
                              tone: outcome.status === "verified" ? "good" : outcome.status === "conflict" ? "warn" : outcome.status === "error" ? "bad" : "muted"
                            }
                          ),
                          /* @__PURE__ */ jsx6("span", { children: outcome.status === "verified" ? `Verified (${outcome.tier})` : outcome.status })
                        ]
                      }
                    ) : null,
                    insp.ok && diff ? /* @__PURE__ */ jsxs6(
                      Button6,
                      {
                        onClick: () => setExpandedDiffs((prev) => ({ ...prev, [tInfo.key]: !diffOpen })),
                        size: "xs",
                        type: "button",
                        variant: "ghost",
                        children: [
                          /* @__PURE__ */ jsx6(DisclosureCaret2, { open: diffOpen }),
                          /* @__PURE__ */ jsxs6("span", { children: [
                            "Diff (",
                            diff.total_changes,
                            ")"
                          ] })
                        ]
                      }
                    ) : null
                  ] })
                ] }),
                dec.selected && issues.length > 0 ? /* @__PURE__ */ jsx6("div", { className: "mt-2 space-y-1.5 pl-7", children: issues.map((issue, idx) => /* @__PURE__ */ jsxs6(
                  "div",
                  {
                    className: issue.severity === "error" ? "fmm-banner-danger" : "fmm-banner-warn",
                    children: [
                      /* @__PURE__ */ jsx6("span", { className: "min-w-0 flex-1", children: issue.message }),
                      /* @__PURE__ */ jsxs6("div", { className: "flex shrink-0 items-center gap-1.5", children: [
                        issue.canKeepDefaultDelegation ? /* @__PURE__ */ jsx6(
                          Button6,
                          {
                            onClick: () => setDecisions((prev) => ({
                              ...prev,
                              [tInfo.key]: { ...dec, keepDefaultDelegation: true }
                            })),
                            size: "xs",
                            type: "button",
                            variant: "outline",
                            children: "Keep backend: default"
                          }
                        ) : null,
                        issue.canSkipPlane ? /* @__PURE__ */ jsxs6(
                          Button6,
                          {
                            onClick: () => setDecisions((prev) => ({
                              ...prev,
                              [tInfo.key]: {
                                ...dec,
                                skipPlanes: { ...dec.skipPlanes, [issue.canSkipPlane]: true }
                              }
                            })),
                            size: "xs",
                            type: "button",
                            variant: "outline",
                            children: [
                              "Skip ",
                              issue.canSkipPlane
                            ]
                          }
                        ) : null,
                        issue.code === "missing_credentials" && issue.provider ? /* @__PURE__ */ jsxs6(
                          Select4,
                          {
                            onValueChange: (newProv) => setDecisions((prev) => ({
                              ...prev,
                              [tInfo.key]: {
                                ...dec,
                                providerRemap: { ...dec.providerRemap, [issue.provider]: newProv }
                              }
                            })),
                            value: dec.providerRemap[issue.provider] ?? "",
                            children: [
                              /* @__PURE__ */ jsx6(SelectTrigger4, { className: "w-36", size: "sm", children: /* @__PURE__ */ jsx6(SelectValue4, { placeholder: "Remap provider\u2026" }) }),
                              /* @__PURE__ */ jsx6(SelectContent4, { children: insp.authenticatedProviders.map((ap) => /* @__PURE__ */ jsxs6(SelectItem4, { value: ap, children: [
                                "Use ",
                                ap
                              ] }, ap)) })
                            ]
                          }
                        ) : null
                      ] })
                    ]
                  },
                  idx
                )) }) : null,
                outcome?.message ? /* @__PURE__ */ jsxs6("div", { className: "mt-2 flex items-center justify-between pl-7 text-xs text-muted-foreground", children: [
                  /* @__PURE__ */ jsx6("span", { children: outcome.message }),
                  outcome.snapshotId ? /* @__PURE__ */ jsx6(
                    CopyButton,
                    {
                      appearance: "button",
                      buttonSize: "xs",
                      label: `Snap ${outcome.snapshotId}`,
                      showLabel: true,
                      text: outcome.snapshotId
                    }
                  ) : null
                ] }) : null,
                diffOpen && diff ? /* @__PURE__ */ jsx6("div", { className: "mt-2 pl-7", children: diff.total_changes === 0 ? /* @__PURE__ */ jsx6("div", { className: "py-1 text-xs text-muted-foreground", children: "Already in sync with pack." }) : [...diff.added, ...diff.changed, ...diff.removed].slice(0, 50).map((d, idx) => /* @__PURE__ */ jsxs6("div", { className: "fmm-diff-line", children: [
                  /* @__PURE__ */ jsx6(
                    "span",
                    {
                      className: d.kind === "added" ? "fmm-diff-added" : d.kind === "removed" ? "fmm-diff-removed" : "fmm-diff-changed",
                      children: d.kind.toUpperCase()
                    }
                  ),
                  /* @__PURE__ */ jsx6("span", { className: "truncate", children: d.path }),
                  /* @__PURE__ */ jsx6("span", { className: "truncate text-muted-foreground", children: d.before === void 0 ? "\u2014" : JSON.stringify(d.before) }),
                  /* @__PURE__ */ jsx6("span", { className: "truncate", children: d.after === void 0 ? "\u2014" : JSON.stringify(d.after) })
                ] }, `${d.path}-${idx}`)) }) : null
              ] }) }, tInfo.key);
            }) })
          ] }, machine.connectionId);
        })
      ] }),
      outcomeList.some((o) => o.status === "verified") ? /* @__PURE__ */ jsxs6("div", { className: "fmm-banner-info", children: [
        /* @__PURE__ */ jsx6(Codicon6, { name: "info", size: "0.9rem" }),
        /* @__PURE__ */ jsx6("span", { children: t("workspace.activeSessionNote") })
      ] }) : null
    ] }),
    /* @__PURE__ */ jsxs6(DialogFooter4, { children: [
      /* @__PURE__ */ jsx6(Button6, { disabled: running, onClick: () => onOpenChange(false), type: "button", variant: "outline", children: "Close" }),
      /* @__PURE__ */ jsxs6(Button6, { disabled: running || selectedCount === 0, onClick: executePush, type: "button", children: [
        /* @__PURE__ */ jsx6(Codicon6, { name: running ? "loading" : "cloud-upload", size: "0.85rem", spinning: running }),
        /* @__PURE__ */ jsx6("span", { children: running ? t("push.pushing") : `${t("push.runPush")} (${selectedCount})` })
      ] })
    ] })
  ] }) });
}

// src-desktop/components/SnapshotHistory.tsx
import {
  Badge as Badge7,
  Button as Button7,
  Codicon as Codicon7,
  ConfirmDialog,
  EmptyState as EmptyState2,
  host as host2
} from "@hermes/plugin-sdk";
import { useState as useState7 } from "react";
import { jsx as jsx7, jsxs as jsxs7 } from "react/jsx-runtime";
function SnapshotHistory({ snapshots, targets, onRestored }) {
  const [confirmSnap, setConfirmSnap] = useState7(null);
  if (snapshots.length === 0) {
    return /* @__PURE__ */ jsx7(
      EmptyState2,
      {
        description: "Pre-change section-scoped 0600 snapshots appear here after each push.",
        title: "No Rollback Snapshots"
      }
    );
  }
  return /* @__PURE__ */ jsxs7("div", { className: "fmm-flat-group", children: [
    snapshots.map((snap) => /* @__PURE__ */ jsxs7("div", { className: "fmm-flat-row", children: [
      /* @__PURE__ */ jsxs7("div", { className: "min-w-0 flex-1", children: [
        /* @__PURE__ */ jsxs7("div", { className: "flex flex-wrap items-center gap-2", children: [
          /* @__PURE__ */ jsx7("span", { className: "text-sm font-medium", children: snap.label || snap.pack_name }),
          /* @__PURE__ */ jsxs7(Badge7, { size: "xs", variant: snap.tier === "A" ? "default" : "muted", children: [
            "Tier ",
            snap.tier
          ] }),
          /* @__PURE__ */ jsx7("span", { className: "fmm-mono text-xs text-muted-foreground", children: snap.handle || snap.profile })
        ] }),
        /* @__PURE__ */ jsxs7("div", { className: "mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground", children: [
          /* @__PURE__ */ jsx7("span", { className: "fmm-mono", children: snap.snapshot_id }),
          /* @__PURE__ */ jsxs7("span", { children: [
            "\xB7 ",
            new Date(snap.created_at).toLocaleString()
          ] }),
          /* @__PURE__ */ jsxs7("span", { children: [
            "\xB7 sections: ",
            snap.had_keys.join(", ") || "none"
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs7(Button7, { onClick: () => setConfirmSnap(snap), size: "xs", type: "button", variant: "outline", children: [
        /* @__PURE__ */ jsx7(Codicon7, { name: "history", size: "0.8rem" }),
        /* @__PURE__ */ jsx7("span", { children: "Restore" })
      ] })
    ] }, snap.snapshot_id)),
    /* @__PURE__ */ jsx7(
      ConfirmDialog,
      {
        confirmLabel: "Restore Snapshot",
        description: confirmSnap ? `Restores sections (${confirmSnap.had_keys.join(", ")}) on ${confirmSnap.handle || confirmSnap.profile} while preserving existing target API keys.` : void 0,
        onClose: () => setConfirmSnap(null),
        onConfirm: async () => {
          if (!confirmSnap) return;
          const res = await rollbackSnapshot(confirmSnap, targets);
          if (!res.ok) {
            throw new Error(res.message);
          }
          host2.notify({ kind: "success", title: "Rollback Verified", message: res.message });
          onRestored();
        },
        open: confirmSnap !== null,
        title: "Restore Pre-Push Snapshot?"
      }
    )
  ] });
}

// src-desktop/components/MatrixWorkspace.tsx
import { Fragment as Fragment4, jsx as jsx8, jsxs as jsxs8 } from "react/jsx-runtime";
function MatrixWorkspace({ ctx, pushDrawerAtom }) {
  const t = usePluginI18n2("fleet-model-matrix");
  const qc = useQueryClient();
  const activeProfile = useValue(host3.state.profile);
  const activeConnId = useValue(host3.state.connectionId);
  const pushOpen = useValue(pushDrawerAtom);
  const [railMode, setRailMode] = useState8("packs");
  const [searchText, setSearchText] = useState8("");
  const [activeTab, setActiveTab] = useState8("auxiliary");
  const [pack, setPack] = useState8(() => createBlankPack("fleet-prod", "Fleet Production"));
  const [dirty, setDirty] = useState8(false);
  const [pushPreselectKeys, setPushPreselectKeys] = useState8(void 0);
  const [captureOpen, setCaptureOpen] = useState8(false);
  const [captureSourceKey, setCaptureSourceKey] = useState8("");
  const [captureName, setCaptureName] = useState8("fleet-capture");
  const [captureTitle, setCaptureTitle] = useState8("Captured Fleet Pack");
  const [captureIncludeModel, setCaptureIncludeModel] = useState8(false);
  const [captureIncludeFallbacks, setCaptureIncludeFallbacks] = useState8(false);
  const [captureIncludeProviders, setCaptureIncludeProviders] = useState8(false);
  const [capturePulling, setCapturePulling] = useState8(false);
  const [pullingActive, setPullingActive] = useState8(false);
  const initialHydratedRef = useRef2(false);
  const [liveSourceInspection, setLiveSourceInspection] = useState8(null);
  const [importOpen, setImportOpen] = useState8(false);
  const [importText, setImportText] = useState8("");
  const [importError, setImportError] = useState8(null);
  const [exportPack, setExportPack] = useState8(null);
  const [exportFormat, setExportFormat] = useState8("yaml");
  const [deleteTargetName, setDeleteTargetName] = useState8(null);
  const packsQuery = useQuery({
    queryKey: ["fmm-packs"],
    queryFn: () => listStoredPacks(ctx)
  });
  const targetsQuery = useQuery({
    queryKey: ["fmm-targets"],
    queryFn: () => discoverFleetTargets(),
    staleTime: 2e4
  });
  const targets = targetsQuery.data?.targets ?? [];
  const targetKeysSig = targets.map((x) => x.key).join(",");
  const fleetQuery = useQuery({
    queryKey: ["fmm-fleet-targets", targetKeysSig],
    queryFn: async () => {
      const inspections2 = await inspectFleetTargetsBatched(targets, activeConnId, activeProfile);
      return { targets, inspections: inspections2, unreachableSources: targetsQuery.data?.unreachableSources ?? [] };
    },
    enabled: targets.length > 0,
    staleTime: 2e4
  });
  const inspections = fleetQuery.data?.inspections ?? [];
  const preferredTarget = useMemo3(
    () => findPreferredTarget(targets, activeConnId, activeProfile),
    [targets, activeConnId, activeProfile]
  );
  const snapshotsQuery = useQuery({
    queryKey: ["fmm-snapshots", targetKeysSig],
    queryFn: () => listAllSnapshots(ctx, targets),
    enabled: railMode === "history" || targets.length > 0
  });
  useEffect2(() => {
    if (initialHydratedRef.current || !packsQuery.isSuccess) return;
    let cancelled = false;
    const list = packsQuery.data ?? [];
    const storedName = getStoredActivePackName(ctx);
    const toLoad = storedName && list.some((p) => p.name === storedName) ? storedName : list[0]?.name;
    if (toLoad) {
      initialHydratedRef.current = true;
      loadStoredPack(ctx, toLoad).then((loaded) => {
        if (!cancelled && loaded) {
          setPack(loaded);
          setDirty(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    if (!preferredTarget) return;
    initialHydratedRef.current = true;
    setPullingActive(true);
    inspectTarget(preferredTarget, { foreground: true }).then((insp) => {
      if (cancelled) return;
      if (insp.ok) {
        setLiveSourceInspection(insp);
        const slug = `${preferredTarget.targetProfile.replace(/[^a-zA-Z0-9._-]/g, "-") || "default"}-live`;
        const hydrated = capturePackFromConfig(insp.rawConfig, {
          name: slug,
          title: `${preferredTarget.displayName || preferredTarget.targetProfile} (Live)`,
          source_hint: insp.target.handle
        });
        setPack(hydrated);
        setDirty(false);
      }
    }).finally(() => {
      if (!cancelled) setPullingActive(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ctx, packsQuery.isSuccess, packsQuery.data, preferredTarget]);
  const selectPack = async (summary) => {
    const loaded = await loadStoredPack(ctx, summary.name);
    if (loaded) {
      setPack(loaded);
      setDirty(false);
      setStoredActivePackName(ctx, loaded.name);
    }
  };
  const updatePack = (updater) => {
    setPack((prev) => updater(prev));
    setDirty(true);
  };
  const handleSavePack = async () => {
    try {
      const saved = await saveStoredPack(ctx, pack);
      setPack(saved);
      setDirty(false);
      setStoredActivePackName(ctx, saved.name);
      await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
      await qc.invalidateQueries({ queryKey: ["fmm-fleet-targets"] });
      host3.notify({ kind: "success", title: "Pack Saved", message: `Saved pack "${saved.title}"` });
    } catch (err) {
      host3.notifyError(err, "Could not save pack");
    }
  };
  const handlePullActiveAgent = async () => {
    const target = preferredTarget;
    if (!target) {
      host3.notifyError("No reachable local agent found to pull from.", "Pull Failed");
      return;
    }
    setPullingActive(true);
    try {
      const insp = await inspectTarget(target, { foreground: true });
      if (!insp.ok) {
        host3.notifyError(insp.error || `Could not inspect ${target.handle}`, "Pull Failed");
        return;
      }
      setLiveSourceInspection(insp);
      const pulled = capturePackFromConfig(insp.rawConfig, {
        name: pack.name,
        title: pack.title,
        source_hint: insp.target.handle,
        scope: pack.scope
      });
      const summary = summarizePack(pulled);
      setPack(pulled);
      setDirty(true);
      host3.notify({
        kind: "success",
        title: "Pulled Live Settings",
        message: `Loaded ${summary.aux_configured_count} aux slot(s), ${summary.routes_count} route(s), and ${summary.moa_presets_count} MoA preset(s) from ${insp.target.handle}`
      });
    } catch (err) {
      host3.notifyError(err, "Could not pull active agent");
    } finally {
      setPullingActive(false);
    }
  };
  useEffect2(() => {
    if (captureOpen && !captureSourceKey && preferredTarget) {
      setCaptureSourceKey(preferredTarget.key);
    }
  }, [captureOpen, captureSourceKey, preferredTarget]);
  const handleCapture = async () => {
    const selectedTarget = targets.find((t2) => t2.key === captureSourceKey);
    if (!selectedTarget) {
      host3.notifyError("Select a reachable source agent first.", "Capture Failed");
      return;
    }
    setCapturePulling(true);
    try {
      const liveInsp = await inspectTarget(selectedTarget, { foreground: true });
      if (!liveInsp.ok) {
        host3.notifyError(liveInsp.error || `Could not read settings from ${selectedTarget.handle}`, "Capture Failed");
        return;
      }
      setLiveSourceInspection(liveInsp);
      const cleanName = captureName.trim().replace(/[^a-zA-Z0-9._-]/g, "-") || "fleet-capture";
      const captured = capturePackFromConfig(liveInsp.rawConfig, {
        name: cleanName,
        title: captureTitle.trim() || cleanName,
        source_hint: liveInsp.target.handle,
        scope: {
          model: captureIncludeModel,
          fallback_providers: captureIncludeFallbacks,
          providers: captureIncludeProviders
        }
      });
      const saved = await saveStoredPack(ctx, captured);
      const summary = summarizePack(saved);
      setPack(saved);
      setDirty(false);
      setStoredActivePackName(ctx, saved.name);
      setCaptureOpen(false);
      await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
      await qc.invalidateQueries({ queryKey: ["fmm-fleet-targets"] });
      host3.notify({
        kind: "success",
        title: "Pack Captured",
        message: `Captured ${summary.aux_configured_count} aux slot(s), ${summary.routes_count} route(s), and ${summary.moa_presets_count} MoA preset(s) from ${liveInsp.target.handle}`
      });
    } catch (err) {
      host3.notifyError(err, "Could not capture pack");
    } finally {
      setCapturePulling(false);
    }
  };
  const handleImport = async () => {
    try {
      setImportError(null);
      const parsed = parsePackText(importText);
      const saved = await saveStoredPack(ctx, parsed);
      setPack(saved);
      setDirty(false);
      setStoredActivePackName(ctx, saved.name);
      setImportOpen(false);
      setImportText("");
      await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
      await qc.invalidateQueries({ queryKey: ["fmm-fleet-targets"] });
      host3.notify({ kind: "success", title: "Pack Imported", message: `Imported pack "${saved.title}"` });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };
  const validationIssues = useMemo3(() => validatePack(pack), [pack]);
  const errorIssues = validationIssues.filter((i) => i.severity === "error");
  const filteredPacks = useMemo3(() => {
    const q = searchText.trim().toLowerCase();
    const list = packsQuery.data ?? [];
    if (!q) return list;
    return list.filter(
      (p) => p.name.toLowerCase().includes(q) || p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    );
  }, [packsQuery.data, searchText]);
  const filteredSnapshots = useMemo3(() => {
    const q = searchText.trim().toLowerCase();
    const list = snapshotsQuery.data ?? [];
    if (!q) return list;
    return list.filter(
      (s) => s.label.toLowerCase().includes(q) || s.snapshot_id.toLowerCase().includes(q) || (s.handle || s.profile).toLowerCase().includes(q)
    );
  }, [snapshotsQuery.data, searchText]);
  const toggleScope = (plane) => {
    const sourceInsp = (pack.source_hint ? inspections.find((i) => i.ok && i.target.handle === pack.source_hint) : void 0) ?? (preferredTarget ? inspections.find((i) => i.ok && i.target.key === preferredTarget.key) : void 0) ?? liveSourceInspection;
    updatePack((prev) => {
      const enabling = !prev.scope[plane];
      const next = {
        ...prev,
        scope: { ...prev.scope, [plane]: enabling }
      };
      if (enabling && sourceInsp?.ok) {
        const raw = sourceInsp.rawConfig;
        if (plane === "model" && !next.model && isPlainObject(raw.model)) {
          next.model = stripSecrets(raw.model);
        }
        if (plane === "fallback_providers" && !next.fallback_providers && Array.isArray(raw.fallback_providers)) {
          next.fallback_providers = stripSecrets(raw.fallback_providers);
        }
        if (plane === "providers" && !next.providers && isPlainObject(raw.providers)) {
          next.providers = sanitizeProviderStubs(raw.providers);
        }
      }
      return next;
    });
  };
  const globalMergeMode = pack.merge_mode.moa === "patch" && pack.merge_mode.delegation === "patch" ? "patch" : "replace";
  const setGlobalMergeMode = (mode) => {
    updatePack((prev) => ({
      ...prev,
      merge_mode: {
        ...prev.merge_mode,
        auxiliary: mode === "replace" ? "replace" : "patch",
        delegation: mode,
        moa: mode
      }
    }));
  };
  const availableProfilesOnActive = useMemo3(
    () => inspections.filter((i) => i.target.connectionId === (activeConnId || "local")).map((i) => i.target.targetProfile),
    [activeConnId, inspections]
  );
  return /* @__PURE__ */ jsxs8("div", { className: "fmm-root", children: [
    /* @__PURE__ */ jsx8(
      PanelHeader,
      {
        actions: /* @__PURE__ */ jsxs8("div", { className: "fmm-header-controls", children: [
          /* @__PURE__ */ jsxs8(Button8, { onClick: handleSavePack, size: "sm", type: "button", variant: dirty ? "secondary" : "outline", children: [
            /* @__PURE__ */ jsx8(Codicon8, { name: "save", size: "0.85rem" }),
            /* @__PURE__ */ jsx8("span", { children: t("workspace.savePack") })
          ] }),
          /* @__PURE__ */ jsxs8(
            Button8,
            {
              disabled: errorIssues.length > 0,
              onClick: () => {
                setPushPreselectKeys(void 0);
                pushDrawerAtom.set(true);
              },
              size: "sm",
              type: "button",
              variant: "default",
              children: [
                /* @__PURE__ */ jsx8(Codicon8, { name: "cloud-upload", size: "0.85rem" }),
                /* @__PURE__ */ jsx8("span", { children: t("workspace.pushCta") })
              ]
            }
          )
        ] }),
        meta: dirty ? /* @__PURE__ */ jsx8(Badge8, { size: "xs", variant: "warn", children: t("workspace.unsavedChanges") }) : /* @__PURE__ */ jsx8("span", { className: "fmm-mono text-xs text-muted-foreground", children: pack.name }),
        subtitle: pack.source_hint ? `${t("plugin.subtitle")} \xB7 captured from ${pack.source_hint}` : t("plugin.subtitle"),
        title: pack.title || t("plugin.title")
      }
    ),
    /* @__PURE__ */ jsxs8("div", { className: "fmm-scope-bar", children: [
      /* @__PURE__ */ jsxs8("div", { className: "fmm-scope-pills", children: [
        /* @__PURE__ */ jsx8("span", { className: "fmm-signal mr-1", children: t("workspace.scopeLabel") }),
        [
          ["auxiliary", "Auxiliary"],
          ["delegation", "Delegation Routes"],
          ["moa", "MoA Presets"]
        ].map(([key, label]) => /* @__PURE__ */ jsxs8(
          "button",
          {
            className: "fmm-scope-chip",
            "data-active": pack.scope[key] ? "true" : "false",
            onClick: () => toggleScope(key),
            type: "button",
            children: [
              /* @__PURE__ */ jsx8(Codicon8, { name: pack.scope[key] ? "check" : "circle-outline", size: "0.75rem" }),
              /* @__PURE__ */ jsx8("span", { children: label })
            ]
          },
          key
        )),
        /* @__PURE__ */ jsx8(Separator, { className: "mx-1 h-4", orientation: "vertical" }),
        [
          ["model", "Main Model (Opt-in)"],
          ["fallback_providers", "Fallbacks (Opt-in)"],
          ["providers", "Provider Stubs (Opt-in)"]
        ].map(([key, label]) => /* @__PURE__ */ jsxs8(
          "button",
          {
            className: "fmm-scope-chip",
            "data-active": pack.scope[key] ? "true" : "false",
            "data-optin": "true",
            onClick: () => toggleScope(key),
            type: "button",
            children: [
              /* @__PURE__ */ jsx8(Codicon8, { name: pack.scope[key] ? "check" : "add", size: "0.75rem" }),
              /* @__PURE__ */ jsx8("span", { children: label })
            ]
          },
          key
        ))
      ] }),
      /* @__PURE__ */ jsxs8("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx8("span", { className: "fmm-signal", children: t("workspace.mergeLabel") }),
        /* @__PURE__ */ jsx8(
          SegmentedControl3,
          {
            onChange: setGlobalMergeMode,
            options: [
              { id: "replace", label: t("workspace.mergeReplace") },
              { id: "patch", label: t("workspace.mergePatch") }
            ],
            sizing: "content",
            value: globalMergeMode
          }
        )
      ] })
    ] }),
    errorIssues.length > 0 ? /* @__PURE__ */ jsx8("div", { className: "px-5 pt-3", children: /* @__PURE__ */ jsx8("div", { className: "fmm-banner-danger", children: /* @__PURE__ */ jsxs8("div", { children: [
      /* @__PURE__ */ jsxs8("strong", { children: [
        errorIssues.length,
        " validation error(s) must be resolved before pushing:"
      ] }),
      " ",
      errorIssues[0].message
    ] }) }) }) : null,
    /* @__PURE__ */ jsxs8(PanelBody, { className: "fmm-panel-body", children: [
      /* @__PURE__ */ jsxs8("div", { className: "fmm-rail-col", children: [
        /* @__PURE__ */ jsxs8("div", { className: "fmm-rail-actions", children: [
          /* @__PURE__ */ jsxs8(
            Button8,
            {
              disabled: pullingActive || !preferredTarget,
              onClick: handlePullActiveAgent,
              size: "sm",
              type: "button",
              variant: "secondary",
              children: [
                /* @__PURE__ */ jsx8(Codicon8, { name: pullingActive ? "loading" : "sync", size: "0.85rem", spinning: pullingActive }),
                /* @__PURE__ */ jsx8("span", { children: pullingActive ? "Pulling Active Agent\u2026" : "Pull Active Agent" })
              ]
            }
          ),
          /* @__PURE__ */ jsxs8(
            Button8,
            {
              onClick: () => {
                if (preferredTarget) setCaptureSourceKey(preferredTarget.key);
                setCaptureOpen(true);
              },
              size: "sm",
              type: "button",
              variant: "outline",
              children: [
                /* @__PURE__ */ jsx8(Codicon8, { name: "device-camera", size: "0.85rem" }),
                /* @__PURE__ */ jsx8("span", { children: t("library.captureBtn") })
              ]
            }
          ),
          /* @__PURE__ */ jsxs8("div", { className: "flex items-center gap-1.5", children: [
            /* @__PURE__ */ jsxs8(
              Button8,
              {
                className: "flex-1",
                onClick: () => {
                  const n = `pack-${(packsQuery.data?.length ?? 0) + 1}`;
                  setPack(createBlankPack(n, `New Pack ${(packsQuery.data?.length ?? 0) + 1}`));
                  setDirty(true);
                },
                size: "xs",
                type: "button",
                variant: "outline",
                children: [
                  /* @__PURE__ */ jsx8(Codicon8, { name: "add", size: "0.75rem" }),
                  /* @__PURE__ */ jsx8("span", { children: "New" })
                ]
              }
            ),
            /* @__PURE__ */ jsxs8(
              Button8,
              {
                className: "flex-1",
                onClick: () => {
                  setImportError(null);
                  setImportOpen(true);
                },
                size: "xs",
                type: "button",
                variant: "outline",
                children: [
                  /* @__PURE__ */ jsx8(Codicon8, { name: "cloud-download", size: "0.75rem" }),
                  /* @__PURE__ */ jsx8("span", { children: "Import" })
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsx8(
            SegmentedControl3,
            {
              className: "w-full",
              onChange: setRailMode,
              options: [
                { id: "packs", label: t("library.packsTab") },
                { id: "history", label: t("library.historyTab") }
              ],
              value: railMode
            }
          )
        ] }),
        /* @__PURE__ */ jsx8(
          PanelList,
          {
            className: "fmm-panel-list",
            onSearchChange: setSearchText,
            searchPlaceholder: t("library.searchPlaceholder"),
            searchValue: searchText,
            children: railMode === "packs" ? filteredPacks.length === 0 ? /* @__PURE__ */ jsx8(
              PanelEmpty,
              {
                description: t("library.emptyPacksDesc"),
                icon: "layers",
                title: t("library.emptyPacks")
              }
            ) : filteredPacks.map((summary) => /* @__PURE__ */ jsx8("div", { className: "mb-1", children: /* @__PURE__ */ jsx8(
              PanelListRow,
              {
                active: pack.name === summary.name,
                icon: "layers",
                menuItems: [
                  {
                    icon: "export",
                    label: "Export YAML / JSON",
                    onSelect: async () => {
                      const loaded = await loadStoredPack(ctx, summary.name);
                      if (loaded) setExportPack(loaded);
                    }
                  },
                  {
                    icon: "trash",
                    label: "Delete Pack",
                    tone: "danger",
                    onSelect: () => setDeleteTargetName(summary.name)
                  }
                ],
                meta: /* @__PURE__ */ jsxs8("span", { className: "flex items-center gap-1", children: [
                  summary.scope.auxiliary ? /* @__PURE__ */ jsxs8(PanelPill, { tone: "muted", children: [
                    "AUX ",
                    summary.aux_configured_count
                  ] }) : null,
                  summary.scope.delegation ? /* @__PURE__ */ jsxs8(PanelPill, { tone: "muted", children: [
                    "R ",
                    summary.routes_count
                  ] }) : null,
                  summary.scope.moa ? /* @__PURE__ */ jsxs8(PanelPill, { tone: "muted", children: [
                    "MOA ",
                    summary.moa_presets_count
                  ] }) : null
                ] }),
                onSelect: () => selectPack(summary),
                rowKey: summary.name,
                title: summary.title
              }
            ) }, summary.name)) : filteredSnapshots.length === 0 ? /* @__PURE__ */ jsx8(
              PanelEmpty,
              {
                description: t("library.emptySnapshotsDesc"),
                icon: "history",
                title: t("library.emptySnapshots")
              }
            ) : filteredSnapshots.map((snap) => /* @__PURE__ */ jsx8(
              PanelListRow,
              {
                active: false,
                icon: "history",
                meta: `Tier ${snap.tier}`,
                onSelect: () => setActiveTab("drift"),
                rowKey: snap.snapshot_id,
                title: `${snap.handle || snap.profile} \xB7 ${snap.pack_name}`
              },
              snap.snapshot_id
            ))
          }
        )
      ] }),
      /* @__PURE__ */ jsxs8(PanelDetail, { children: [
        /* @__PURE__ */ jsxs8("div", { className: "fmm-tabs-bar", children: [
          /* @__PURE__ */ jsx8(Tabs, { onValueChange: (v) => setActiveTab(v), value: activeTab, children: /* @__PURE__ */ jsxs8(TabsList, { children: [
            /* @__PURE__ */ jsx8(TabsTrigger, { value: "auxiliary", children: t("workspace.tabAuxiliary") }),
            /* @__PURE__ */ jsx8(TabsTrigger, { value: "delegation", children: t("workspace.tabDelegation") }),
            /* @__PURE__ */ jsx8(TabsTrigger, { value: "moa", children: t("workspace.tabMoa") }),
            /* @__PURE__ */ jsx8(TabsTrigger, { value: "drift", children: t("workspace.tabDrift") })
          ] }) }),
          /* @__PURE__ */ jsx8("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ jsxs8(
            Button8,
            {
              onClick: () => setExportPack(pack),
              size: "xs",
              type: "button",
              variant: "ghost",
              children: [
                /* @__PURE__ */ jsx8(Codicon8, { name: "export", size: "0.8rem" }),
                /* @__PURE__ */ jsx8("span", { children: t("library.exportBtn") })
              ]
            }
          ) })
        ] }),
        /* @__PURE__ */ jsxs8("div", { className: "pt-2", children: [
          pack.scope.model && activeTab !== "drift" ? /* @__PURE__ */ jsxs8("div", { className: "fmm-section mb-4", children: [
            /* @__PURE__ */ jsx8(PanelSectionLabel, { className: "mb-2", children: "Primary Agent Model (Opt-in)" }),
            /* @__PURE__ */ jsx8("div", { className: "fmm-flat-group", children: /* @__PURE__ */ jsx8("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx8("div", { className: "w-full", children: /* @__PURE__ */ jsx8(
              ListRow4,
              {
                action: /* @__PURE__ */ jsx8(
                  ModelSlotPicker,
                  {
                    allowAuto: false,
                    model: pack.model?.default || "",
                    onChange: (next) => updatePack((prev) => ({
                      ...prev,
                      model: {
                        ...prev.model ?? {},
                        provider: next.provider,
                        default: next.model,
                        reasoning_effort: next.reasoning_effort ?? prev.model?.reasoning_effort
                      }
                    })),
                    ownerConnectionId: activeConnId ?? void 0,
                    profile: activeProfile,
                    provider: pack.model?.provider || "",
                    reasoningEffort: pack.model?.reasoning_effort || ""
                  }
                ),
                description: "Included only because Main Model (Opt-in) is enabled for this pack.",
                title: "Primary Model"
              }
            ) }) }) })
          ] }) : null,
          activeTab === "auxiliary" ? /* @__PURE__ */ jsx8(
            AuxiliaryEditor,
            {
              auxiliary: pack.auxiliary,
              disabled: !pack.scope.auxiliary,
              onChange: (nextAux) => updatePack((prev) => ({ ...prev, auxiliary: nextAux })),
              ownerConnectionId: activeConnId ?? void 0,
              profile: activeProfile
            }
          ) : null,
          activeTab === "delegation" ? /* @__PURE__ */ jsx8(
            DelegationEditor,
            {
              availableProfiles: availableProfilesOnActive,
              delegation: pack.delegation,
              disabled: !pack.scope.delegation,
              onChange: (nextDel) => updatePack((prev) => ({ ...prev, delegation: nextDel })),
              ownerConnectionId: activeConnId ?? void 0,
              profile: activeProfile
            }
          ) : null,
          activeTab === "moa" ? /* @__PURE__ */ jsx8(
            MoaEditor,
            {
              disabled: !pack.scope.moa,
              moa: pack.moa,
              onChange: (nextMoa) => updatePack((prev) => ({ ...prev, moa: nextMoa })),
              ownerConnectionId: activeConnId ?? void 0,
              profile: activeProfile
            }
          ) : null,
          activeTab === "drift" ? /* @__PURE__ */ jsxs8("div", { className: "space-y-6", children: [
            fleetQuery.error ? /* @__PURE__ */ jsx8(
              ErrorState,
              {
                description: String(fleetQuery.error),
                title: "Could not enumerate connected fleet"
              }
            ) : /* @__PURE__ */ jsx8(
              DriftMatrix,
              {
                inspections,
                loading: fleetQuery.isFetching,
                onOpenPushForTarget: (targetKey) => {
                  setPushPreselectKeys([targetKey]);
                  pushDrawerAtom.set(true);
                },
                onPullTargetIntoPack: (insp) => {
                  const pulled = capturePackFromConfig(insp.rawConfig, {
                    name: pack.name,
                    title: pack.title,
                    source_hint: insp.target.handle,
                    scope: pack.scope
                  });
                  setPack(pulled);
                  setDirty(true);
                  host3.notify({
                    kind: "info",
                    title: "Pulled Live Routing",
                    message: `Pulled routing state from ${insp.target.handle} into "${pack.title}"`
                  });
                },
                onRefresh: () => fleetQuery.refetch(),
                pack
              }
            ),
            /* @__PURE__ */ jsxs8("div", { className: "fmm-section", children: [
              /* @__PURE__ */ jsxs8("div", { className: "fmm-section-head", children: [
                /* @__PURE__ */ jsx8("h3", { className: "fmm-section-title", children: "Rollback History" }),
                /* @__PURE__ */ jsxs8(Button8, { onClick: () => snapshotsQuery.refetch(), size: "xs", type: "button", variant: "ghost", children: [
                  /* @__PURE__ */ jsx8(Codicon8, { name: "refresh", size: "0.8rem" }),
                  /* @__PURE__ */ jsx8("span", { children: "Refresh" })
                ] })
              ] }),
              /* @__PURE__ */ jsx8(
                SnapshotHistory,
                {
                  onRestored: () => {
                    fleetQuery.refetch();
                    snapshotsQuery.refetch();
                  },
                  snapshots: snapshotsQuery.data ?? [],
                  targets
                }
              )
            ] })
          ] }) : null,
          activeTab !== "drift" ? /* @__PURE__ */ jsxs8("div", { className: "fmm-section mt-6", children: [
            /* @__PURE__ */ jsx8(PanelSectionLabel, { className: "mb-2", children: "Pack Identity" }),
            /* @__PURE__ */ jsxs8("div", { className: "fmm-flat-group", children: [
              /* @__PURE__ */ jsx8("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx8("div", { className: "w-full", children: /* @__PURE__ */ jsx8(
                ListRow4,
                {
                  action: /* @__PURE__ */ jsx8(
                    Input5,
                    {
                      className: "w-64",
                      onChange: (e) => updatePack((prev) => ({ ...prev, title: e.target.value })),
                      value: pack.title
                    }
                  ),
                  description: "Display title shown in Pack Library and Push Drawer",
                  title: "Pack Title"
                }
              ) }) }),
              /* @__PURE__ */ jsx8("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx8("div", { className: "w-full", children: /* @__PURE__ */ jsx8(
                ListRow4,
                {
                  action: /* @__PURE__ */ jsx8(
                    Input5,
                    {
                      className: "fmm-mono w-64",
                      onChange: (e) => updatePack((prev) => ({
                        ...prev,
                        name: e.target.value.replace(/[^a-zA-Z0-9._-]/g, "-")
                      })),
                      value: pack.name
                    }
                  ),
                  description: "Unique slug used by CLI and RPC (^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$)",
                  title: "Pack Slug"
                }
              ) }) })
            ] })
          ] }) : null
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx8(Dialog5, { onOpenChange: setCaptureOpen, open: captureOpen, children: /* @__PURE__ */ jsxs8(DialogContent5, { children: [
      /* @__PURE__ */ jsxs8(DialogHeader5, { children: [
        /* @__PURE__ */ jsx8(DialogTitle5, { children: t("library.captureBtn") }),
        /* @__PURE__ */ jsx8(DialogDescription5, { children: "Reads Auxiliary, Delegation, and MoA config from any live agent while stripping all API keys and secrets." })
      ] }),
      /* @__PURE__ */ jsxs8("div", { className: "space-y-3 py-2", children: [
        /* @__PURE__ */ jsxs8("div", { children: [
          /* @__PURE__ */ jsx8("div", { className: "fmm-signal mb-1", children: "Source Agent" }),
          /* @__PURE__ */ jsxs8(Select5, { onValueChange: setCaptureSourceKey, value: captureSourceKey, children: [
            /* @__PURE__ */ jsx8(SelectTrigger5, { className: "w-full", children: /* @__PURE__ */ jsx8(SelectValue5, { placeholder: "Choose a reachable agent\u2026" }) }),
            /* @__PURE__ */ jsx8(SelectContent5, { children: targets.filter((tgt) => tgt.reachable).map((tgt) => /* @__PURE__ */ jsxs8(SelectItem5, { value: tgt.key, children: [
              tgt.handle,
              " (",
              tgt.connectionLabel,
              ")"
            ] }, tgt.key)) })
          ] })
        ] }),
        /* @__PURE__ */ jsxs8("div", { children: [
          /* @__PURE__ */ jsx8("div", { className: "fmm-signal mb-1", children: "Pack Title" }),
          /* @__PURE__ */ jsx8(Input5, { onChange: (e) => setCaptureTitle(e.target.value), value: captureTitle })
        ] }),
        /* @__PURE__ */ jsxs8("div", { children: [
          /* @__PURE__ */ jsx8("div", { className: "fmm-signal mb-1", children: "Pack Slug" }),
          /* @__PURE__ */ jsx8(
            Input5,
            {
              className: "fmm-mono",
              onChange: (e) => setCaptureName(e.target.value),
              value: captureName
            }
          )
        ] }),
        /* @__PURE__ */ jsx8(
          ToggleRow4,
          {
            checked: captureIncludeModel,
            description: "Keep OFF by default so specialist agents preserve their primary model.",
            label: "Include Primary Model (Opt-in)",
            onChange: setCaptureIncludeModel
          }
        ),
        /* @__PURE__ */ jsx8(
          ToggleRow4,
          {
            checked: captureIncludeFallbacks,
            description: "Include ordered fallback_providers list (secrets stripped).",
            label: "Include Fallbacks (Opt-in)",
            onChange: setCaptureIncludeFallbacks
          }
        ),
        /* @__PURE__ */ jsx8(
          ToggleRow4,
          {
            checked: captureIncludeProviders,
            description: "Include non-secret provider endpoint stubs (base_url, api_mode, key_env).",
            label: "Include Provider Stubs (Opt-in)",
            onChange: setCaptureIncludeProviders
          }
        )
      ] }),
      /* @__PURE__ */ jsxs8(DialogFooter5, { children: [
        /* @__PURE__ */ jsx8(Button8, { disabled: capturePulling, onClick: () => setCaptureOpen(false), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx8(Button8, { disabled: !captureSourceKey || capturePulling, onClick: handleCapture, type: "button", children: capturePulling ? /* @__PURE__ */ jsxs8(Fragment4, { children: [
          /* @__PURE__ */ jsx8(Codicon8, { name: "loading", size: "0.85rem", spinning: true }),
          /* @__PURE__ */ jsx8("span", { children: "Capturing\u2026" })
        ] }) : /* @__PURE__ */ jsx8("span", { children: "Capture Pack" }) })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx8(Dialog5, { onOpenChange: setImportOpen, open: importOpen, children: /* @__PURE__ */ jsxs8(DialogContent5, { className: "max-w-xl", children: [
      /* @__PURE__ */ jsxs8(DialogHeader5, { children: [
        /* @__PURE__ */ jsx8(DialogTitle5, { children: t("library.importBtn") }),
        /* @__PURE__ */ jsx8(DialogDescription5, { children: "Paste YAML or JSON pack content. Literal secrets are automatically stripped on import." })
      ] }),
      /* @__PURE__ */ jsxs8("div", { className: "space-y-2 py-2", children: [
        /* @__PURE__ */ jsx8(
          Textarea,
          {
            className: "fmm-mono fmm-textarea-import",
            onChange: (e) => setImportText(e.target.value),
            placeholder: "Paste Model Matrix Pack YAML or JSON\u2026",
            value: importText
          }
        ),
        importError ? /* @__PURE__ */ jsx8("div", { className: "fmm-banner-danger", children: importError }) : null
      ] }),
      /* @__PURE__ */ jsxs8(DialogFooter5, { children: [
        /* @__PURE__ */ jsx8(Button8, { onClick: () => setImportOpen(false), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx8(Button8, { disabled: !importText.trim(), onClick: handleImport, type: "button", children: "Import Pack" })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx8(Dialog5, { onOpenChange: (open) => !open && setExportPack(null), open: exportPack !== null, children: /* @__PURE__ */ jsxs8(DialogContent5, { className: "fmm-dialog-md", children: [
      /* @__PURE__ */ jsxs8(DialogHeader5, { children: [
        /* @__PURE__ */ jsxs8(DialogTitle5, { children: [
          "Export Pack \xB7 ",
          exportPack?.title
        ] }),
        /* @__PURE__ */ jsxs8(DialogDescription5, { children: [
          "Secret-free portable bundle (raw API keys removed; only symbolic $",
          "{ENV_VAR}",
          " refs kept)."
        ] })
      ] }),
      exportPack ? /* @__PURE__ */ jsxs8("div", { className: "space-y-3 py-2", children: [
        /* @__PURE__ */ jsxs8("div", { className: "flex items-center justify-between", children: [
          /* @__PURE__ */ jsx8(
            SegmentedControl3,
            {
              onChange: (v) => setExportFormat(v),
              options: [
                { id: "yaml", label: "YAML" },
                { id: "json", label: "JSON" }
              ],
              sizing: "content",
              value: exportFormat
            }
          ),
          /* @__PURE__ */ jsx8(
            CopyButton2,
            {
              appearance: "button",
              label: "Copy Bundle",
              showLabel: true,
              text: serializePack(exportPack, exportFormat)
            }
          )
        ] }),
        /* @__PURE__ */ jsx8(
          Textarea,
          {
            className: "fmm-mono fmm-textarea-export",
            readOnly: true,
            value: serializePack(exportPack, exportFormat)
          }
        )
      ] }) : null,
      /* @__PURE__ */ jsx8(DialogFooter5, { children: /* @__PURE__ */ jsx8(Button8, { onClick: () => setExportPack(null), type: "button", variant: "outline", children: "Close" }) })
    ] }) }),
    /* @__PURE__ */ jsx8(
      ConfirmDialog2,
      {
        confirmLabel: "Delete Pack",
        description: deleteTargetName ? `Permanently remove "${deleteTargetName}" from your saved pack library?` : void 0,
        destructive: true,
        onClose: () => setDeleteTargetName(null),
        onConfirm: async () => {
          if (!deleteTargetName) return;
          await deleteStoredPack(ctx, deleteTargetName);
          await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
          if (pack.name === deleteTargetName) {
            setPack(createBlankPack("fleet-prod", "Fleet Production"));
            setDirty(false);
          }
          setDeleteTargetName(null);
        },
        open: deleteTargetName !== null,
        title: "Delete Matrix Pack?"
      }
    ),
    /* @__PURE__ */ jsx8(
      PushDrawer,
      {
        ctx,
        initialSelectedKeys: pushPreselectKeys,
        inspections,
        onOpenChange: (nextOpen) => pushDrawerAtom.set(nextOpen),
        onPushCompleted: () => {
          void qc.invalidateQueries({ queryKey: ["fmm-fleet-targets"] });
          void qc.invalidateQueries({ queryKey: ["fmm-snapshots"] });
          void fleetQuery.refetch();
          void snapshotsQuery.refetch();
        },
        onRefreshFleet: () => fleetQuery.refetch(),
        open: pushOpen,
        pack: deepClone(pack)
      }
    )
  ] });
}

// src-desktop/i18n.ts
var MATRIX_BASE_BUNDLES = {
  en: {
    plugin: {
      title: "Fleet Model Matrix",
      subtitle: "Sync Auxiliary, Delegation routes, and MoA presets across your fleet",
      navLabel: "Model Matrix",
      paletteOpen: "Open Fleet Model Matrix",
      palettePush: "Fleet Model Matrix: Preview & Push to Fleet",
      targetSingular: "Profile",
      targetPlural: "Profiles",
      machineSingular: "Gateway",
      machinePlural: "Gateways"
    },
    library: {
      title: "Matrix Packs",
      searchPlaceholder: "Filter packs or snapshots\u2026",
      captureBtn: "Capture from Live Profile\u2026",
      newPackBtn: "New Blank Pack",
      importBtn: "Import YAML / JSON",
      exportBtn: "Export",
      packsTab: "Saved Packs",
      historyTab: "Rollback History",
      emptyPacks: "No Matrix Packs yet",
      emptyPacksDesc: "Capture a live profile or create a pack to start syncing.",
      emptySnapshots: "No rollback snapshots recorded",
      emptySnapshotsDesc: "Snapshots are saved with 0600 permissions before every push."
    },
    workspace: {
      scopeLabel: "Planes",
      mergeLabel: "Merge",
      mergeReplace: "Authoritative Replace",
      mergePatch: "Patch / Upsert",
      pushCta: "Preview & Push to Fleet\u2026",
      savePack: "Save Pack",
      unsavedChanges: "Unsaved edits",
      saved: "Saved",
      tabAuxiliary: "Auxiliary Tasks",
      tabDelegation: "Delegation Routing",
      tabMoa: "Mixture of Agents",
      tabDrift: "Fleet Drift Matrix",
      optInWarning: "Opt-in identity planes modify primary identity if enabled",
      activeSessionNote: "Changes apply immediately to new sessions and auxiliary calls; active chat sessions keep cached delegate_task tool schemas until /new or /reset."
    },
    push: {
      title: "Preview & Push to Fleet",
      subtitle: "Select targets, review preflight & structural diff, and verify readback.",
      targetsHeading: "Fleet Targets",
      groupsLabel: "Target Groups",
      saveGroupBtn: "Save Group",
      preflightHeading: "Preflight Readiness",
      diffHeading: "Structural Diff",
      runPush: "Push to Selected Targets",
      pushing: "Pushing & verifying\u2026",
      tierABadge: "Tier A \xB7 Atomic RPC",
      tierBBadge: "Tier B \xB7 Standard RPC Fallback \xB7 Install plugin on remote for atomic snapshots"
    }
  }
};
var MATRIX_SHELL_WORDING = {
  redesign: {
    en: {
      plugin: {
        targetSingular: "Agent",
        targetPlural: "Agents",
        machineSingular: "Machine",
        machinePlural: "Machines"
      },
      library: {
        captureBtn: "Capture from Live Agent\u2026"
      }
    }
  }
};

// src-desktop/styles.css
var styles_default = "/* Fleet Model Matrix \u2014 Semantic-token-only flat layout (DESIGN.md) */\n\n.fmm-root {\n  display: flex;\n  flex-direction: column;\n  height: 100%;\n  min-height: 0;\n  padding: 12px 24px 16px;\n  color: var(--ui-text-primary, var(--portal-text-primary));\n  font-family: var(--portal-font-body, inherit);\n}\n\n.fmm-panel-body {\n  display: flex;\n  flex: 1 1 0%;\n  min-height: 0;\n  flex-direction: row;\n  gap: 20px;\n  overflow: hidden;\n  padding-top: 12px;\n}\n\n.fmm-rail-col {\n  width: 260px;\n  flex: 0 0 260px;\n  display: flex;\n  flex-direction: column;\n  min-height: 0;\n}\n\n.fmm-panel-list {\n  width: 100% !important;\n  min-height: 0;\n  flex: 1 1 auto;\n}\n\n.fmm-dialog-wide {\n  max-width: 56rem !important;\n  width: calc(100vw - 32px);\n}\n\n.fmm-dialog-md {\n  max-width: 42rem !important;\n  width: calc(100vw - 32px);\n}\n\n.fmm-detail-min-w {\n  min-width: 14rem;\n}\n\n.fmm-mono-truncate {\n  min-width: 0;\n  max-width: 16rem;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.fmm-catalog-popover {\n  width: 22rem;\n  padding: 0;\n}\n\n.fmm-push-scroll {\n  max-height: 65vh;\n  padding-right: 8px;\n}\n\n.fmm-textarea-import {\n  min-height: 14rem;\n  font-size: 0.75rem;\n}\n\n.fmm-textarea-export {\n  min-height: 16rem;\n  font-size: 0.75rem;\n}\n\n.fmm-meta-caption {\n  font-size: 0.7rem;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n}\n\n.fmm-meta-micro {\n  font-size: 0.68rem;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n}\n\n.fmm-stage-header {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 12px 16px;\n  padding: 16px 20px 12px;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-display-title {\n  margin: 0;\n  font-family: var(--portal-font-display, inherit);\n  font-size: var(--portal-type-display-lg-size, 1.875rem);\n  font-weight: var(--portal-weight-display, 400);\n  letter-spacing: var(--portal-tracking-display, -0.02em);\n  line-height: 1.15;\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-subtitle {\n  margin: 4px 0 0;\n  font-size: var(--portal-type-ui-size, 0.875rem);\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n}\n\n.fmm-header-controls {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 10px;\n}\n\n.fmm-scope-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px 16px;\n  padding: 10px 20px;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-scope-pills {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n}\n\n.fmm-scope-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 28px;\n  padding: 0 10px;\n  border-radius: var(--portal-radius-control, 3px);\n  border: 1px solid var(--ui-stroke-secondary, var(--portal-stroke-hairline));\n  background: transparent;\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n  font-size: 0.75rem;\n  font-weight: 500;\n  cursor: pointer;\n  transition: background-color var(--portal-motion-fast, 120ms) var(--portal-ease, ease-out);\n}\n\n.fmm-scope-chip:hover {\n  transition: none;\n  background: var(--portal-surface-row-hover, var(--ui-row-hover-background));\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-scope-chip[data-active='true'] {\n  background: var(--portal-surface-brand-selected, var(--ui-row-active-background));\n  border-color: var(--portal-text-brand, var(--ui-accent));\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-scope-chip[data-optin='true'] {\n  border-style: dashed;\n}\n\n.fmm-mono {\n  font-family: var(--portal-font-mono, monospace);\n}\n\n.fmm-signal {\n  font-family: var(--portal-font-signal, var(--portal-font-mono, monospace));\n  font-size: var(--portal-type-caption-size, 0.75rem);\n  letter-spacing: var(--portal-tracking-caption, 0.06em);\n  text-transform: uppercase;\n  color: var(--ui-text-quaternary, var(--portal-text-quaternary));\n}\n\n.fmm-workspace-body {\n  display: flex;\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow: hidden;\n  padding: 0 16px;\n}\n\n.fmm-rail {\n  width: 260px;\n  flex: 0 0 260px;\n  display: flex;\n  flex-direction: column;\n  min-height: 0;\n  padding: 14px 14px 16px 4px;\n  border-right: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-rail-actions {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  margin-bottom: 10px;\n}\n\n.fmm-rail-row-sub {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  margin-top: 2px;\n  font-size: 0.6875rem;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n}\n\n.fmm-main-stage {\n  flex: 1 1 auto;\n  min-width: 0;\n  min-height: 0;\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  padding: 12px 4px 16px 20px;\n}\n\n.fmm-tabs-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding-bottom: 10px;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-tabs-bar [role='tablist'] {\n  flex-wrap: wrap;\n  height: auto;\n  max-width: 100%;\n}\n\n.fmm-tab-content {\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow-y: auto;\n  padding: 18px 2px 32px;\n}\n\n/* Flat section rhythm \u2014 Rows, Not Cards-in-Cards */\n.fmm-section {\n  margin-bottom: 24px;\n}\n\n.fmm-section-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  margin-bottom: 8px;\n}\n\n.fmm-section-title {\n  margin: 0;\n  font-size: var(--portal-type-section-size, 0.875rem);\n  font-weight: 600;\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-flat-group {\n  background: var(--ui-bg-card, var(--portal-surface-card));\n  border-radius: var(--portal-radius-card, 4px);\n  padding: 0 14px;\n}\n\n.fmm-flat-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px 14px;\n  padding: 11px 0;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-flat-row:last-child {\n  border-bottom: none;\n}\n\n.fmm-flat-row:hover {\n  background: transparent;\n}\n\n.fmm-toolbar-strip {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 10px 14px;\n  margin-bottom: 20px;\n  background: var(--ui-bg-card, var(--portal-surface-card));\n  border-radius: var(--portal-radius-card, 4px);\n}\n\n.fmm-slot-trigger {\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  min-width: 0;\n  max-width: 100%;\n  overflow: hidden;\n  min-height: 32px;\n  padding: 4px 10px;\n  border-radius: var(--portal-radius-control, 3px);\n  border: 1px solid var(--ui-stroke-secondary, var(--portal-stroke-hairline));\n  background: var(--portal-surface-control, transparent);\n  color: var(--ui-text-primary, var(--portal-text-primary));\n  font-size: 0.78rem;\n  cursor: pointer;\n  transition: background-color var(--portal-motion-fast, 120ms) var(--portal-ease, ease-out);\n}\n\n.fmm-slot-trigger:hover {\n  transition: none;\n  background: var(--portal-surface-control-hover, var(--portal-surface-row-hover));\n}\n\n.fmm-slot-trigger[data-auto='true'] {\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n}\n\n.fmm-banner-warn {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 10px 12px;\n  border-radius: var(--portal-radius-card, 4px);\n  background: var(--portal-badge-warn-fill, var(--portal-surface-card));\n  color: var(--portal-status-attention, var(--ui-text-primary));\n  font-size: 0.78rem;\n}\n\n.fmm-banner-danger {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 10px 12px;\n  border-radius: var(--portal-radius-card, 4px);\n  background: var(--portal-surface-danger, var(--portal-surface-card));\n  border: 1px solid var(--portal-stroke-danger, var(--ui-stroke-secondary));\n  color: var(--portal-text-danger, var(--ui-text-primary));\n  font-size: 0.78rem;\n}\n\n.fmm-banner-info {\n  display: flex;\n  align-items: flex-start;\n  gap: 10px;\n  padding: 10px 12px;\n  border-radius: var(--portal-radius-card, 4px);\n  background: var(--portal-surface-brand-card, var(--ui-bg-card));\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n  font-size: 0.78rem;\n}\n\n.fmm-table-wrap {\n  width: 100%;\n  overflow-x: auto;\n  background: var(--ui-bg-card, var(--portal-surface-card));\n  border-radius: var(--portal-radius-card, 4px);\n}\n\n.fmm-table {\n  width: 100%;\n  border-collapse: collapse;\n  font-size: 0.8125rem;\n}\n\n.fmm-table th {\n  text-align: left;\n  padding: 10px 12px;\n  font-family: var(--portal-font-signal, var(--portal-font-mono, monospace));\n  font-size: 0.7rem;\n  font-weight: 500;\n  text-transform: uppercase;\n  letter-spacing: 0.06em;\n  color: var(--ui-text-quaternary, var(--portal-text-quaternary));\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-table td {\n  padding: 10px 12px;\n  vertical-align: middle;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-table tr:last-child td {\n  border-bottom: none;\n}\n\n.fmm-table tr:hover td {\n  background: var(--portal-surface-row-hover, transparent);\n}\n\n.fmm-diff-line {\n  display: grid;\n  grid-template-columns: 70px minmax(160px, 1fr) minmax(120px, 1fr) minmax(120px, 1fr);\n  gap: 8px;\n  padding: 6px 8px;\n  font-family: var(--portal-font-mono, monospace);\n  font-size: 0.72rem;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-diff-line:last-child {\n  border-bottom: none;\n}\n\n.fmm-diff-added {\n  color: var(--ui-green, var(--portal-status-online));\n}\n\n.fmm-diff-removed {\n  color: var(--portal-text-danger, var(--ui-text-primary));\n}\n\n.fmm-diff-changed {\n  color: var(--portal-status-attention, var(--ui-text-primary));\n}\n\n.fmm-flow-connector {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  padding: 8px 0 8px 14px;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n  font-size: 0.75rem;\n}\n\n.fmm-flow-line {\n  width: 1px;\n  height: 18px;\n  background: var(--ui-stroke-secondary, var(--portal-stroke-hairline));\n}\n\n/* Responsive layouts: Medium (640-1023px) & Compact (<640px) */\n@media (max-width: 960px) {\n  .fmm-panel-body {\n    flex-direction: column !important;\n    gap: 16px;\n    overflow-y: auto;\n  }\n\n  .fmm-rail-col {\n    width: 100%;\n    flex: 0 0 auto;\n    max-height: 280px;\n  }\n\n  .fmm-workspace-body {\n    flex-direction: column;\n    overflow-y: auto;\n  }\n\n  .fmm-rail {\n    width: 100%;\n    flex: 0 0 auto;\n    max-height: 280px;\n    border-right: none;\n    border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n    padding: 12px 0;\n  }\n\n  .fmm-main-stage {\n    padding: 12px 0 24px;\n    overflow: visible;\n  }\n}\n\n@media (max-width: 639px) {\n  .fmm-root {\n    padding: 10px 12px 14px;\n  }\n\n  .fmm-stage-header {\n    padding: 12px 14px;\n  }\n\n  .fmm-scope-bar {\n    padding: 8px 14px;\n  }\n\n  .fmm-workspace-body {\n    padding: 0 12px;\n  }\n\n  .fmm-diff-line {\n    grid-template-columns: 1fr;\n    gap: 2px;\n  }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .fmm-scope-chip,\n  .fmm-slot-trigger {\n    transition: none;\n  }\n}\n";

// src-desktop/index.tsx
import { jsx as jsx9, jsxs as jsxs9 } from "react/jsx-runtime";
var PLUGIN_ID = "fleet-model-matrix";
var ROUTE_PATH = "/model-matrix";
var STYLE_ELEMENT_ID = "fleet-model-matrix-styles";
var openPushDrawerAtom = atom(false);
function injectStyles() {
  if (typeof document === "undefined") return () => {
  };
  let el = document.getElementById(STYLE_ELEMENT_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ELEMENT_ID;
    el.textContent = styles_default;
    document.head.appendChild(el);
  }
  return () => {
    const existing = document.getElementById(STYLE_ELEMENT_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  };
}
function MatrixSettingsPage() {
  return /* @__PURE__ */ jsxs9("div", { className: "space-y-4", children: [
    /* @__PURE__ */ jsxs9("div", { className: "fmm-flat-group", children: [
      /* @__PURE__ */ jsx9("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx9("div", { className: "w-full", children: /* @__PURE__ */ jsx9(
        ListRow5,
        {
          action: /* @__PURE__ */ jsxs9(Button9, { onClick: () => host4.navigate(ROUTE_PATH), size: "sm", type: "button", variant: "default", children: [
            /* @__PURE__ */ jsx9(Codicon9, { name: "layers", size: "0.85rem" }),
            /* @__PURE__ */ jsx9("span", { children: "Open Model Matrix" })
          ] }),
          description: "Manage, diff, push, and roll back Auxiliary, Delegation model_map, and MoA presets across local profiles and connected machines.",
          title: "Fleet Model Matrix Workspace"
        }
      ) }) }),
      /* @__PURE__ */ jsx9("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx9("div", { className: "w-full", children: /* @__PURE__ */ jsx9(
        ListRow5,
        {
          action: /* @__PURE__ */ jsxs9(
            Button9,
            {
              onClick: () => {
                openPushDrawerAtom.set(true);
                host4.navigate(ROUTE_PATH);
              },
              size: "sm",
              type: "button",
              variant: "outline",
              children: [
                /* @__PURE__ */ jsx9(Codicon9, { name: "cloud-upload", size: "0.85rem" }),
                /* @__PURE__ */ jsx9("span", { children: "Preview & Push\u2026" })
              ]
            }
          ),
          description: "Runs preflight checks, structural diff preview, and readback verification across selected targets.",
          title: "Fleet Sync & Preflight"
        }
      ) }) })
    ] }),
    /* @__PURE__ */ jsxs9("div", { className: "fmm-banner-info", children: [
      /* @__PURE__ */ jsx9(Codicon9, { name: "info", size: "0.9rem" }),
      /* @__PURE__ */ jsx9("span", { children: "Changes apply immediately to new sessions and auxiliary calls; active chat sessions keep cached delegate_task tool schemas until /new or /reset." })
    ] })
  ] });
}
var plugin = {
  id: PLUGIN_ID,
  name: "Fleet Model Matrix",
  description: "Manage, diff, push, and roll back Auxiliary, Delegation model_map, and MoA presets across local profiles and connected machines.",
  register(ctx) {
    const disposeStyles = injectStyles();
    ctx.onDispose(disposeStyles);
    ctx.i18n.register(MATRIX_BASE_BUNDLES, MATRIX_SHELL_WORDING);
    ctx.register({
      id: "route",
      area: ROUTES_AREA,
      title: "Fleet Model Matrix",
      data: { path: ROUTE_PATH },
      render: () => /* @__PURE__ */ jsx9(MatrixWorkspace, { ctx, pushDrawerAtom: openPushDrawerAtom })
    });
    ctx.register({
      id: "nav",
      area: SIDEBAR_NAV_AREA,
      order: 65,
      data: {
        codicon: "layers",
        label: ctx.i18n.t("plugin.navLabel"),
        path: ROUTE_PATH
      }
    });
    const openContrib = {
      id: "palette-open",
      label: ctx.i18n.t("plugin.paletteOpen"),
      keywords: ["model", "matrix", "auxiliary", "delegation", "moa", "fleet", "sync", "presets"],
      run: () => host4.navigate(ROUTE_PATH)
    };
    const pushContrib = {
      id: "palette-push",
      label: ctx.i18n.t("plugin.palettePush"),
      keywords: ["push", "fleet", "sync", "diff", "model", "matrix"],
      run: () => {
        openPushDrawerAtom.set(true);
        host4.navigate(ROUTE_PATH);
      }
    };
    ctx.register({
      id: "palette-open",
      area: PALETTE_AREA,
      data: openContrib
    });
    ctx.register({
      id: "palette-push",
      area: PALETTE_AREA,
      data: pushContrib
    });
    ctx.registerSettingsPage({
      id: "settings",
      title: "Fleet Model Matrix",
      icon: "layers",
      order: 40,
      render: () => /* @__PURE__ */ jsx9(MatrixSettingsPage, {})
    });
    ctx.onEvent("plugin", (evt) => {
      if (evt.plugin === PLUGIN_ID) {
        void queryClient.invalidateQueries({ queryKey: ["fmm-fleet-targets"] });
        void queryClient.invalidateQueries({ queryKey: ["fmm-snapshots"] });
      }
    });
  }
};
var index_default = plugin;
export {
  index_default as default
};
