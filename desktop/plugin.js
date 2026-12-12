// src-desktop/index.tsx
import {
  atom,
  Button as Button8,
  Codicon as Codicon8,
  host as host3,
  ListRow as ListRow5,
  PALETTE_AREA,
  queryClient,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA
} from "@hermes/plugin-sdk";

// src-desktop/components/MatrixWorkspace.tsx
import {
  Badge as Badge7,
  Button as Button7,
  Codicon as Codicon7,
  ConfirmDialog,
  CopyButton,
  Dialog as Dialog5,
  DialogContent as DialogContent5,
  DialogDescription as DialogDescription5,
  DialogFooter as DialogFooter5,
  DialogHeader as DialogHeader5,
  DialogTitle as DialogTitle5,
  host as host2,
  Input as Input6,
  PanelBody,
  PanelDetail,
  PanelEmpty,
  PanelHeader,
  PanelList,
  PanelListRow,
  PanelPill,
  SegmentedControl as SegmentedControl4,
  Select as Select6,
  SelectContent as SelectContent6,
  SelectItem as SelectItem6,
  SelectTrigger as SelectTrigger6,
  SelectValue as SelectValue6,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  usePluginI18n as usePluginI18n2,
  useQuery,
  useQueryClient,
  useValue
} from "@hermes/plugin-sdk";
import { useCallback as useCallback2, useEffect as useEffect2, useMemo as useMemo4, useRef as useRef2, useState as useState7 } from "react";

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
var AUX_TIMEOUT_DEFAULTS = {
  approval: 30,
  curator: 600,
  goal_judge: 60,
  group_router: 20,
  kanban_decomposer: 180,
  mcp: 30,
  memory_query_rewrite: 8,
  moa_aggregator: 900,
  moa_reference: 900,
  monitor: 60,
  profile_describer: 60,
  title_generation: 30,
  tts_audio_tags: 30
};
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
  "auth_token",
  "agent_key"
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
    timeout: AUX_TIMEOUT_DEFAULTS[slotKey] ?? 120,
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
function normalizeSingleAuxSlot(slotKey, rawSlot, includeDefaults) {
  const base = includeDefaults ? defaultAuxSlot(slotKey) : {};
  const merged = { ...base, ...stripSecrets(rawSlot) };
  if ("provider" in merged) {
    const provider = typeof merged.provider === "string" ? merged.provider.trim() : "";
    merged.provider = !provider || provider.toLowerCase() === "auto" ? "auto" : provider;
  }
  for (const key of ["model", "base_url"]) {
    if (key in merged) {
      const value = merged[key];
      merged[key] = typeof value === "string" ? value.trim() : "";
    }
  }
  if (merged.reasoning_effort === false) {
    merged.reasoning_effort = "none";
  }
  if (slotKey === "moa_reference" || slotKey === "moa_aggregator") {
    delete merged.reasoning_effort;
  }
  return merged;
}
function normalizeAuxiliary(raw, opts) {
  const includeDefaults = Boolean(opts?.includeBuiltinDefaults);
  const src = isPlainObject(raw) ? stripSecrets(raw) : {};
  const out = {};
  if (includeDefaults || "transient_retries" in src) {
    const retriesRaw = src.transient_retries;
    const retries = typeof retriesRaw === "number" && Number.isFinite(retriesRaw) ? Math.max(0, Math.min(6, Math.trunc(retriesRaw))) : 2;
    if (includeDefaults || retries !== 2 || "transient_retries" in src) {
      out.transient_retries = retries;
    }
  }
  if (includeDefaults || "free_only" in src) {
    out.free_only = Boolean(src.free_only ?? false);
  }
  if (includeDefaults || "openrouter_model" in src) {
    out.openrouter_model = typeof src.openrouter_model === "string" ? src.openrouter_model.trim() : "";
  }
  if (includeDefaults || "stream_only_base_urls" in src) {
    out.stream_only_base_urls = Array.isArray(src.stream_only_base_urls) ? src.stream_only_base_urls.flatMap((x) => typeof x === "string" && x.trim() ? [x.trim()] : []) : [];
  }
  if (includeDefaults) {
    for (const slot of BUILTIN_AUX_SLOTS) {
      const rawSlot = isPlainObject(src[slot]) ? src[slot] : {};
      out[slot] = normalizeSingleAuxSlot(slot, rawSlot, true);
    }
  } else {
    for (const slot of BUILTIN_AUX_SLOTS) {
      if (isPlainObject(src[slot])) {
        out[slot] = normalizeSingleAuxSlot(slot, src[slot], false);
      }
    }
  }
  for (const [key, val] of Object.entries(src)) {
    if (AUX_GLOBAL_KEYS.has(key) || RETIRED_AUX_SLOTS.has(key) || BUILTIN_AUX_SLOTS.includes(key)) {
      continue;
    }
    if (SLOT_KEY_RE.test(key) && isPlainObject(val)) {
      out[key] = normalizeSingleAuxSlot(key, val, false);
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
      const extraPresetKeys = {};
      for (const [ek, ev] of Object.entries(v)) {
        if (ek !== "enabled" && ek !== "reference_models" && ek !== "aggregator" && ek !== "reference_temperature" && ek !== "aggregator_temperature" && ek !== "reference_timeout" && ek !== "degraded_reference_policy" && ek !== "fanout") {
          extraPresetKeys[ek] = stripSecrets(ev);
        }
      }
      presets[k] = {
        ...extraPresetKeys,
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
  if (scope.fallback_providers) {
    pack.fallback_providers = Array.isArray(src.fallback_providers) ? stripSecrets(src.fallback_providers) : [];
  }
  if (scope.providers) {
    pack.providers = isPlainObject(src.providers) ? sanitizeProviderStubs(src.providers) : {};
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
  const rawMoa = isPlainObject(config.moa) ? config.moa : {};
  const hasMoaPresets = isPlainObject(rawMoa.presets) && Object.keys(rawMoa.presets).length > 0 || Array.isArray(rawMoa.reference_models) && rawMoa.reference_models.length > 0;
  const scope = {
    ...defaultScope(),
    moa: hasMoaPresets,
    ...opts.scope
  };
  const merge_mode = {
    ...defaultMergeMode(),
    ...opts.merge_mode
  };
  return normalizePack({
    version: 1,
    name: opts.name,
    title: opts.title || opts.name,
    description: opts.description || `Captured from ${opts.source_hint || "live agent"}`,
    source_hint: opts.source_hint || "",
    scope,
    merge_mode,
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
    if (pack.auxiliary.transient_retries !== void 0 && (typeof pack.auxiliary.transient_retries !== "number" || pack.auxiliary.transient_retries < 0 || pack.auxiliary.transient_retries > 6)) {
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
  if (pack.scope.fallback_providers && pack.fallback_providers !== void 0) {
    if (!Array.isArray(pack.fallback_providers)) {
      issues.push({
        severity: "error",
        path: "fallback_providers",
        code: "invalid_fallback_providers",
        message: "fallback_providers must be a list."
      });
    } else {
      pack.fallback_providers.forEach((fb, idx) => {
        const fpath = `fallback_providers[${idx}]`;
        if (!isPlainObject(fb)) {
          issues.push({
            severity: "error",
            path: fpath,
            code: "invalid_fallback_entry",
            message: `Fallback #${idx + 1} must be an object.`
          });
          return;
        }
        const model = String(fb.model ?? "").trim();
        const provider = String(fb.provider ?? "").trim();
        const baseUrl = String(fb.base_url ?? "").trim();
        if (!model) {
          issues.push({
            severity: "error",
            path: `${fpath}.model`,
            code: "missing_fallback_model",
            message: `Fallback #${idx + 1} requires a model.`
          });
        }
        if (!provider && !baseUrl) {
          issues.push({
            severity: "error",
            path: `${fpath}.provider`,
            code: "missing_fallback_provider",
            message: `Fallback #${idx + 1} requires a provider or base_url.`
          });
        }
        issues.push(...validateThinkingEffort(provider, model, fb.reasoning_effort, `${fpath}.reasoning_effort`));
      });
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
function canonicalAuxSlotForDiff(slotKey, raw) {
  if (!isPlainObject(raw)) return void 0;
  const s = stripSecrets(raw);
  const provRaw = typeof s.provider === "string" ? s.provider.trim() : "";
  const prov = !provRaw || provRaw.toLowerCase() === "auto" ? "auto" : provRaw;
  const out = { provider: prov };
  const model = typeof s.model === "string" ? s.model.trim() : "";
  if (model) out.model = model;
  const baseUrl = typeof s.base_url === "string" ? s.base_url.trim() : "";
  if (baseUrl) out.base_url = baseUrl;
  if (typeof s.api_key === "string" && ENV_VAR_TEMPLATE_RE.test(s.api_key.trim())) {
    out.api_key = s.api_key.trim();
  }
  if (slotKey !== "moa_reference" && slotKey !== "moa_aggregator") {
    if (s.reasoning_effort === false) out.reasoning_effort = "none";
    else if (typeof s.reasoning_effort === "string" && s.reasoning_effort.trim()) {
      out.reasoning_effort = s.reasoning_effort.trim().toLowerCase();
    }
  }
  if (slotKey !== "review") {
    const defT = BUILTIN_AUX_SLOTS.includes(slotKey) ? AUX_TIMEOUT_DEFAULTS[slotKey] ?? 120 : void 0;
    if (typeof s.timeout === "number" && Number.isFinite(s.timeout) && s.timeout !== defT) {
      out.timeout = s.timeout;
    }
  }
  if (slotKey === "vision" && typeof s.download_timeout === "number" && s.download_timeout !== 30) {
    out.download_timeout = s.download_timeout;
  }
  if (slotKey === "compression" && typeof s.no_progress_timeout === "number") {
    out.no_progress_timeout = s.no_progress_timeout;
  }
  if (s.enabled === false) out.enabled = false;
  if (slotKey === "title_generation") {
    if (s.model_upgrade_enabled === false) out.model_upgrade_enabled = false;
    if (s.prefer_fast_model === true) out.prefer_fast_model = true;
    if (typeof s.language === "string" && s.language.trim()) out.language = s.language.trim();
  }
  if (typeof s.api_mode === "string" && s.api_mode.trim()) {
    out.api_mode = s.api_mode.trim();
  }
  const keyEnv = [s.key_env, s.api_key_env].find((value) => typeof value === "string" && value.trim());
  if (typeof keyEnv === "string") out.key_env = keyEnv.trim();
  if (typeof s.max_input_tokens === "number" && s.max_input_tokens > 0) {
    out.max_input_tokens = s.max_input_tokens;
  }
  if (isPlainObject(s.extra_body) && Object.keys(s.extra_body).length > 0) {
    out.extra_body = s.extra_body;
  }
  if (Array.isArray(s.fallback_chain) && s.fallback_chain.length > 0) {
    out.fallback_chain = s.fallback_chain;
  }
  if (Object.keys(out).length === 1 && out.provider === "auto") {
    return void 0;
  }
  return out;
}
function canonicalDelegationOptionForDiff(raw) {
  if (!isPlainObject(raw)) return void 0;
  const s = stripSecrets(raw);
  const out = {};
  const daybreak = Boolean(s.daybreak);
  for (const [k, v] of Object.entries(s)) {
    if (k === "api_key") {
      if (typeof v === "string" && ENV_VAR_TEMPLATE_RE.test(v.trim())) out[k] = v.trim();
      continue;
    }
    if (k === "daybreak") {
      if (daybreak) out.daybreak = true;
      continue;
    }
    if (k === "provider") {
      let p = typeof v === "string" ? v.trim() : "";
      if (daybreak) p = "openai-codex";
      else if (p.toLowerCase() === "auto") p = "";
      if (p) out.provider = p;
      continue;
    }
    if (k === "base_url" || k === "api_mode" || k === "reasoning_effort" || k === "service_tier") {
      if (k === "reasoning_effort" && v === false) out[k] = "none";
      else if (typeof v === "string" && v.trim()) {
        out[k] = k === "reasoning_effort" || k === "service_tier" ? v.trim().toLowerCase() : v.trim();
      }
      continue;
    }
    if (k === "fallback_providers") {
      if (Array.isArray(v) && v.length > 0) out[k] = v;
      continue;
    }
    if (v !== void 0 && v !== null) {
      out[k] = typeof v === "string" && (k === "name" || k === "description" || k === "model") ? v.trim() : v;
    }
  }
  return out;
}
function canonicalMoaSlotForDiff(raw, includeEnabled) {
  const s = isPlainObject(raw) ? stripSecrets(raw) : {};
  const out = {
    provider: typeof s.provider === "string" ? s.provider.trim() : "",
    model: typeof s.model === "string" ? s.model.trim() : ""
  };
  if (s.reasoning_effort === false) out.reasoning_effort = "none";
  else if (typeof s.reasoning_effort === "string" && s.reasoning_effort.trim()) {
    out.reasoning_effort = s.reasoning_effort.trim().toLowerCase();
  }
  if (includeEnabled) out.enabled = s.enabled !== false;
  for (const [k, v] of Object.entries(s)) {
    if (k === "provider" || k === "model" || k === "reasoning_effort" || k === "enabled" || k === "api_key") {
      continue;
    }
    if (v !== void 0 && v !== null) out[k] = v;
  }
  return out;
}
function canonicalMoaPresetForDiff(raw) {
  if (!isPlainObject(raw)) return void 0;
  const s = stripSecrets(raw);
  const refs = Array.isArray(s.reference_models) ? s.reference_models.filter(isPlainObject).map((r) => canonicalMoaSlotForDiff(r, true)) : [];
  const agg = canonicalMoaSlotForDiff(s.aggregator, false);
  const out = {
    enabled: s.enabled !== false,
    reference_models: refs,
    aggregator: agg,
    degraded_reference_policy: s.degraded_reference_policy === "silent" ? "silent" : "loud",
    fanout: normalizeMoaFanout(s.fanout)
  };
  for (const k of ["reference_temperature", "aggregator_temperature", "reference_timeout"]) {
    if (typeof s[k] === "number" && Number.isFinite(s[k])) {
      out[k] = s[k];
    }
  }
  for (const [k, v] of Object.entries(s)) {
    if (!(k in out) && k !== "reference_temperature" && k !== "aggregator_temperature" && k !== "reference_timeout" && v !== void 0 && v !== null) {
      out[k] = v;
    }
  }
  return out;
}
function buildStructuralDiff(currentConfig, pack, effectiveScope = pack.scope) {
  const added = [];
  const changed = [];
  const removed = [];
  let unchanged = 0;
  const compareSlot = (plane, path, before, after) => {
    const bClean = before === void 0 ? void 0 : redactDisplayValue(before);
    const aClean = after === void 0 ? void 0 : redactDisplayValue(after);
    if (bClean === void 0 && aClean === void 0) {
      unchanged += 1;
    } else if (bClean === void 0 && aClean !== void 0) {
      added.push({ plane, path, kind: "added", before: void 0, after: aClean });
    } else if (bClean !== void 0 && aClean === void 0) {
      removed.push({ plane, path, kind: "removed", before: bClean, after: void 0 });
    } else if (!stableEquals(bClean, aClean)) {
      changed.push({ plane, path, kind: "changed", before: bClean, after: aClean });
    } else {
      unchanged += 1;
    }
  };
  if (effectiveScope.auxiliary) {
    const curAuxRaw = isPlainObject(currentConfig.auxiliary) ? currentConfig.auxiliary : {};
    const packAuxRaw = isPlainObject(pack.auxiliary) ? pack.auxiliary : {};
    const curRetries = typeof curAuxRaw.transient_retries === "number" ? curAuxRaw.transient_retries : 2;
    const packRetries = typeof packAuxRaw.transient_retries === "number" ? packAuxRaw.transient_retries : 2;
    if ("transient_retries" in packAuxRaw) {
      compareSlot("auxiliary", "auxiliary.transient_retries", curRetries, packRetries);
    }
    const curFree = Boolean(curAuxRaw.free_only);
    const packFree = Boolean(packAuxRaw.free_only);
    if ("free_only" in packAuxRaw) {
      compareSlot("auxiliary", "auxiliary.free_only", curFree, packFree);
    }
    const curOr = typeof curAuxRaw.openrouter_model === "string" ? curAuxRaw.openrouter_model.trim() : "";
    const packOr = typeof packAuxRaw.openrouter_model === "string" ? packAuxRaw.openrouter_model.trim() : "";
    if ("openrouter_model" in packAuxRaw) {
      compareSlot("auxiliary", "auxiliary.openrouter_model", curOr, packOr);
    }
    const curUrls = Array.isArray(curAuxRaw.stream_only_base_urls) ? curAuxRaw.stream_only_base_urls : [];
    const packUrls = Array.isArray(packAuxRaw.stream_only_base_urls) ? packAuxRaw.stream_only_base_urls : [];
    if ("stream_only_base_urls" in packAuxRaw) {
      compareSlot("auxiliary", "auxiliary.stream_only_base_urls", curUrls, packUrls);
    }
    const allSlots = /* @__PURE__ */ new Set([
      ...Object.keys(curAuxRaw).filter(
        (k) => !AUX_GLOBAL_KEYS.has(k) && !RETIRED_AUX_SLOTS.has(k) && isPlainObject(curAuxRaw[k])
      ),
      ...Object.keys(packAuxRaw).filter(
        (k) => !AUX_GLOBAL_KEYS.has(k) && !RETIRED_AUX_SLOTS.has(k) && isPlainObject(packAuxRaw[k])
      )
    ]);
    for (const slot of allSlots) {
      const current = curAuxRaw[slot];
      const incoming = packAuxRaw[slot];
      const patch = pack.merge_mode.auxiliary === "patch";
      if (patch && !isPlainObject(incoming)) {
        unchanged += 1;
        continue;
      }
      const bCanon = canonicalAuxSlotForDiff(slot, current);
      const next = isPlainObject(incoming) ? { ...patch && isPlainObject(current) ? current : {}, ...incoming } : void 0;
      if (next && (next.api_key === void 0 || next.api_key === null || next.api_key === "") && isPlainObject(current)) {
        next.api_key = current.api_key;
      }
      const aCanon = canonicalAuxSlotForDiff(slot, next);
      if (bCanon === void 0 && aCanon === void 0) {
        unchanged += 1;
      } else if (bCanon !== void 0 && aCanon === void 0) {
        changed.push({
          plane: "auxiliary",
          path: `auxiliary.${slot}`,
          kind: "changed",
          before: bCanon,
          after: { provider: "auto" }
        });
      } else {
        compareSlot("auxiliary", `auxiliary.${slot}`, bCanon, aCanon);
      }
    }
  }
  if (effectiveScope.delegation) {
    const curDel = normalizeDelegation(currentConfig.delegation);
    compareSlot("delegation", "delegation.backend", curDel.backend, pack.delegation.backend);
    if (pack.delegation.backend === "default" || curDel.backend === "default") {
      compareSlot("delegation", "delegation.provider", curDel.provider || void 0, pack.delegation.provider || void 0);
      compareSlot("delegation", "delegation.model", curDel.model || void 0, pack.delegation.model || void 0);
    }
    for (const boundKey of [
      "max_concurrent_children",
      "max_iterations",
      "max_spawn_depth",
      "child_timeout_seconds",
      "max_summary_chars",
      "inherit_mcp_toolsets"
    ]) {
      const bVal = curDel[boundKey];
      const aVal = pack.delegation[boundKey];
      if (aVal !== void 0 || pack.merge_mode.delegation === "replace" && bVal !== void 0) {
        compareSlot("delegation", `delegation.${boundKey}`, bVal, aVal);
      }
    }
    const curMM = curDel.backends?.model_map;
    const packMM = pack.delegation.backends?.model_map;
    if (packMM) {
      compareSlot(
        "delegation",
        "delegation.backends.model_map.default",
        curMM?.default || void 0,
        packMM.default || void 0
      );
      compareSlot(
        "delegation",
        "delegation.backends.model_map.active_preset",
        curMM?.active_preset || void 0,
        packMM.active_preset || void 0
      );
      const curByName = new Map(
        (curMM?.options ?? []).map((o) => [o.name, canonicalDelegationOptionForDiff(o)])
      );
      const packByName = new Map(
        packMM.options.map((o) => [o.name, canonicalDelegationOptionForDiff(o)])
      );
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
      const curPresets = (curMM?.presets ?? []).map((p) => ({
        name: p.name,
        default: p.default,
        options: p.options.map((o) => canonicalDelegationOptionForDiff(o))
      }));
      const packPresets = packMM.presets.map((p) => ({
        name: p.name,
        default: p.default,
        options: p.options.map((o) => canonicalDelegationOptionForDiff(o))
      }));
      if (!stableEquals(curPresets, packPresets)) {
        compareSlot("delegation", "delegation.model_map.presets", curPresets, packPresets);
      }
    }
    const curPR = curDel.backends?.profile_routes;
    const packPR = pack.delegation.backends?.profile_routes;
    const curHasPR = Boolean(curPR && (curPR.default || curPR.profiles.length > 0));
    const packHasPR = Boolean(packPR && (packPR.default || packPR.profiles.length > 0));
    if ((curHasPR || packHasPR) && !stableEquals(curPR, packPR)) {
      compareSlot("delegation", "delegation.profile_routes", curHasPR ? curPR : void 0, packHasPR ? packPR : void 0);
    }
  }
  if (effectiveScope.moa) {
    const rawCurMoa = isPlainObject(currentConfig.moa) ? currentConfig.moa : {};
    const curHasPresets = isPlainObject(rawCurMoa.presets) && Object.keys(rawCurMoa.presets).length > 0;
    const curMoa = curHasPresets ? normalizeMoa(rawCurMoa) : null;
    compareSlot("moa", "moa.default_preset", curMoa?.default_preset || void 0, pack.moa.default_preset || void 0);
    compareSlot("moa", "moa.active_preset", curMoa?.active_preset || void 0, pack.moa.active_preset || void 0);
    compareSlot("moa", "moa.privacy_filter", curMoa?.privacy_filter || void 0, pack.moa.privacy_filter || void 0);
    const curPresetsMap = curMoa ? curMoa.presets : {};
    for (const [name, preset] of Object.entries(pack.moa.presets)) {
      compareSlot(
        "moa",
        `moa.presets.${name}`,
        canonicalMoaPresetForDiff(curPresetsMap[name]),
        canonicalMoaPresetForDiff(preset)
      );
    }
    if (pack.merge_mode.moa === "replace") {
      for (const name of Object.keys(curPresetsMap)) {
        if (!(name in pack.moa.presets)) {
          compareSlot("moa", `moa.presets.${name}`, canonicalMoaPresetForDiff(curPresetsMap[name]), void 0);
        }
      }
    }
  }
  if (effectiveScope.model && pack.model) {
    const cleanModel = (raw) => {
      if (!isPlainObject(raw)) return void 0;
      const s = stripSecrets(raw);
      const out = {};
      for (const [k, v] of Object.entries(s)) {
        if (k === "api_key" && !(typeof v === "string" && ENV_VAR_TEMPLATE_RE.test(v.trim()))) continue;
        if (v !== void 0 && v !== null && v !== "") out[k] = v;
      }
      return Object.keys(out).length > 0 ? out : void 0;
    };
    compareSlot("model", "model", cleanModel(currentConfig.model), cleanModel(pack.model));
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
  const sections = ["delegation", "auxiliary", "moa", "model", "fallback_providers", "providers"];
  const combined = {};
  let foundAny = false;
  const routeArg = resolveRouteArg(route);
  let cursor = 0;
  const workers = Array.from({ length: 2 }, async () => {
    while (cursor < sections.length) {
      const section = sections[cursor];
      cursor += 1;
      try {
        const res = await host.requestProfile(
          routeArg,
          "cli.exec",
          { argv: ["-p", route.targetProfile, "config", "get", section, "--json"] },
          25e3,
          options
        );
        const text = typeof res?.output === "string" ? res.output : typeof res?.stdout === "string" ? res.stdout : "";
        if (res?.blocked || res?.code !== 0 || !text) continue;
        const raw = text.trim();
        const objStart = raw.indexOf("{");
        const arrStart = raw.indexOf("[");
        let start = -1;
        if (objStart >= 0 && arrStart >= 0) start = Math.min(objStart, arrStart);
        else start = Math.max(objStart, arrStart);
        if (start < 0) continue;
        const parsed = JSON.parse(raw.slice(start));
        if (parsed !== null && parsed !== void 0) {
          combined[section] = parsed;
          foundAny = true;
        }
      } catch {
      }
    }
  });
  await Promise.all(workers);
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
async function inspectFleetTargetsBatched(targets, activeConnId, activeProfile, maxConcurrency = 2) {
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
  const quick = Boolean(opts?.quick);
  const release = await retainRouteSocket(target.route, reqOpts);
  try {
    const [fullRes, mtimeRes, modelOptsRes, runtimeRes, pingRes] = quick ? await Promise.all([
      host.requestProfile(
        routeArg,
        "config.get",
        { key: "full" },
        fullTimeout,
        reqOpts
      ).catch(() => null),
      host.requestProfile(routeArg, "config.get", { key: "mtime" }, 1e4, reqOpts).catch(() => null),
      Promise.resolve(null),
      Promise.resolve(null),
      Promise.resolve(
        null
      )
    ]) : await Promise.all([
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
      pingRes?.ok && pingRes.profile === target.targetProfile
    );
    if (hasPluginRpc) {
      const candidate = await host.requestProfile(
        routeArg,
        "plugin.fleet-model-matrix.inspect_profile",
        { profile: target.targetProfile },
        1e4,
        reqOpts
      ).catch(() => null);
      if (candidate?.ok && candidate.profile === target.targetProfile) {
        tierAState = candidate;
      }
    }
    if (hasPluginRpc && !tierAState) {
      throw new Error("The agent did not return its routing settings. Refresh before syncing.");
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
      if (quick) {
        const candidate = await host.requestProfile(
          routeArg,
          "plugin.fleet-model-matrix.inspect_profile",
          { profile: target.targetProfile },
          8e3,
          reqOpts
        ).catch(() => null);
        if (candidate?.ok && candidate.profile === target.targetProfile) {
          tierAState = candidate;
          if (typeof tierAState.mtime === "number") mtime = tierAState.mtime;
          const tierASections = {};
          for (const sec of ["auxiliary", "delegation", "moa", "model", "fallback_providers", "providers"]) {
            if (tierAState[sec] !== void 0) {
              tierASections[sec] = tierAState[sec];
            }
          }
          safeConfig = { ...safeConfig, ...stripSecrets(tierASections) };
        }
      }
      if (!tierAState && !("auxiliary" in safeConfig) && !("delegation" in safeConfig) && !("moa" in safeConfig)) {
        const cliCfg = await fetchCliJsonConfig(target.route, reqOpts);
        if (cliCfg) {
          safeConfig = { ...safeConfig, ...stripSecrets(cliCfg) };
        } else {
          throw new Error(`Could not read config from ${target.handle} (gateway timed out and CLI fallback unavailable).`);
        }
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
      tier: tierAState ? "A" : "B",
      mtime,
      rawConfig: safeConfig,
      normalizedAux: normalizeAuxiliary(safeConfig.auxiliary),
      normalizedDelegation: normalizeDelegation(safeConfig.delegation),
      normalizedMoa: normalizeMoa(safeConfig.moa),
      authenticatedProviders,
      catalogProviders,
      advancedDelegationActive,
      availableProfilesOnMachine: [],
      managedError: typeof tierAState?.managed === "string" && tierAState.managed ? tierAState.managed : tierAState?.managed === true ? "Configuration is managed by system policy." : null,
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
async function fetchAgentPluginInventory(route) {
  const routeArg = resolveRouteArg(route);
  try {
    const res = await host.requestProfile(
      routeArg,
      "plugins.manage",
      { action: "list" },
      12e3
    );
    if (Array.isArray(res?.plugins)) {
      return res.plugins;
    }
  } catch {
  }
  try {
    const res = await host.requestProfile(
      routeArg,
      "cli.exec",
      { argv: ["-p", route.targetProfile, "plugins", "list", "--json"] },
      15e3
    );
    const text = typeof res?.output === "string" ? res.output : typeof res?.stdout === "string" ? res.stdout : "";
    if (res?.blocked || res?.code !== 0 || !text) return [];
    const raw = text.trim();
    const arrStart = raw.indexOf("[");
    const objStart = raw.indexOf("{");
    const start = arrStart >= 0 && objStart >= 0 ? Math.min(arrStart, objStart) : Math.max(arrStart, objStart);
    if (start < 0) return [];
    const parsed = JSON.parse(raw.slice(start));
    if (Array.isArray(parsed)) return parsed;
    if (isPlainObject(parsed) && Array.isArray(parsed.plugins)) return parsed.plugins;
  } catch {
  }
  return [];
}
function inferPluginNameFromAuxSlot(slotKey) {
  const lower = slotKey.toLowerCase();
  if (lower.startsWith("hermes_switchyard_")) return "hermes-switchyard";
  if (lower.startsWith("alchemy_task_")) return "alchemy-task";
  if (lower.startsWith("hermes_mini_")) return "hermes-mini";
  const parts = lower.split("_").filter(Boolean);
  if (parts.length >= 3 && (parts[0] === "hermes" || parts[1] === "task")) {
    return `${parts[0]}-${parts[1]}`;
  }
  return null;
}
function detectRequiredPluginsForPack(pack, effectiveScope, sourcePlugins = []) {
  const found = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const row of sourcePlugins) {
    if (row.name) byName.set(row.name, row);
    if (row.key) byName.set(row.key, row);
  }
  const addSpec = (name, reason, row) => {
    if (!name || found.has(name)) return;
    found.set(name, {
      name,
      key: row?.key,
      catalogName: row?.catalog_name || name,
      repo: row?.repo,
      sha: row?.installed_sha || row?.pinned_sha,
      reason
    });
  };
  if (effectiveScope.delegation && (pack.delegation.backend === "model_map" || pack.delegation.backend === "profile_routes")) {
    const advRow = byName.get("advanced-delegation");
    addSpec("advanced-delegation", `Delegation (${pack.delegation.backend})`, advRow);
  }
  if (effectiveScope.auxiliary) {
    const sortedPlugins = [...sourcePlugins].filter((p) => typeof p.name === "string" && p.name.length > 0).sort((a, b) => b.name.length - a.name.length);
    for (const slotKey of getAuxPluginSlots(pack.auxiliary)) {
      const slot = pack.auxiliary[slotKey];
      if (!isPlainObject(slot)) continue;
      const prov = typeof slot.provider === "string" ? slot.provider.trim().toLowerCase() : "";
      if (!prov || prov === "auto") continue;
      const lowerKey = slotKey.toLowerCase();
      const matched = sortedPlugins.find((p) => {
        const norm = p.name.toLowerCase().replace(/-/g, "_");
        return lowerKey === norm || lowerKey.startsWith(`${norm}_`);
      });
      if (matched) {
        if (matched.status === "disabled") continue;
        addSpec(matched.name, `Auxiliary (${slotKey})`, matched);
      } else {
        const inferred = inferPluginNameFromAuxSlot(slotKey);
        if (inferred) {
          const inferredRow = byName.get(inferred);
          if (inferredRow?.status === "disabled") continue;
          addSpec(inferred, `Auxiliary (${slotKey})`, inferredRow);
        }
      }
    }
  }
  const usedProviders = collectPackProviders(pack, effectiveScope);
  for (const prov of usedProviders) {
    const row = byName.get(prov);
    if (row && row.status !== "disabled") {
      addSpec(row.name, `Provider (${prov})`, row);
    }
  }
  return [...found.values()];
}
async function ensureRequiredPluginsOnTarget(route, required) {
  if (required.length === 0) return [];
  const routeArg = resolveRouteArg(route);
  const destPlugins = await fetchAgentPluginInventory(route);
  const activated = [];
  for (const req of required) {
    const existing = destPlugins.find(
      (p) => p.name === req.name || req.key && p.key === req.key || p.catalog_name === req.name
    );
    if (existing && (existing.status === "enabled" || existing.status === "active")) {
      continue;
    }
    const action = existing ? "toggle" : "install";
    const res = await host.requestProfile(
      routeArg,
      "plugins.manage",
      existing ? { action, key: existing.key || existing.name, enable: true } : { action, enable: true, catalog_name: req.catalogName || req.name },
      existing ? 2e4 : 6e4,
      { spawnPriority: "foreground" }
    );
    if (res?.ok !== true || res.enabled === false || res.restart_required === true) {
      throw new Error("Check " + req.name + " in Hermes Market, then refresh agents before applying.");
    }
    activated.push(req.name);
  }
  return activated;
}
function evaluateTargetPreflight(inspection, pack, allTargetsOnMachine, decision, opts) {
  if (!inspection.ok) {
    return inspection.preflightIssues;
  }
  const issues = [...inspection.preflightIssues];
  const { pack: effectivePack, effectiveScope } = computeTargetPackView(pack, decision);
  const autoEnable = opts?.autoEnablePlugins === true;
  const autoPluginNames = new Set(
    autoEnable ? detectRequiredPluginsForPack(effectivePack, effectiveScope, opts?.sourcePlugins ?? []).map((p) => p.name) : []
  );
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
      if (autoPluginNames.has(providerId)) continue;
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
  if (!autoEnable && effectiveScope.delegation && (effectivePack.delegation.backend === "model_map" || effectivePack.delegation.backend === "profile_routes") && !inspection.advancedDelegationActive) {
    issues.push({
      severity: "error",
      code: "missing_advanced_delegation",
      plane: "delegation",
      canSkipPlane: "delegation",
      canKeepDefaultDelegation: true,
      message: `Enable advanced-delegation on ${inspection.target.handle}, use default delegation or skip this section.`
    });
  }
  if (effectiveScope.delegation && effectivePack.delegation.backend === "profile_routes") {
    const profileRoutes = effectivePack.delegation.backends?.profile_routes?.profiles ?? [];
    for (const pr of profileRoutes) {
      if (allTargetsOnMachine.length > 0 && !allTargetsOnMachine.includes(pr.name)) {
        issues.push({
          severity: "error",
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
var pendingSnapshotIndexWrite = Promise.resolve();
async function saveClientSnapshot(ctx, snap) {
  const sanitized = {
    ...snap,
    sections: stripSecrets(snap.sections)
  };
  await writeJsonFile(ctx, `snapshots/${sanitized.snapshot_id}.json`, sanitized);
  const updateIndex = pendingSnapshotIndexWrite.then(async () => {
    const index = await readJsonFile(ctx, SNAPSHOTS_INDEX_FILE, []);
    const next = [sanitized, ...index.filter((s) => s.snapshot_id !== sanitized.snapshot_id)].slice(0, 100);
    await writeJsonFile(ctx, SNAPSHOTS_INDEX_FILE, next);
  });
  pendingSnapshotIndexWrite = updateIndex.catch(() => {
  });
  await updateIndex;
}
async function listAllSnapshots(ctx, targets) {
  const localList = await readJsonFile(ctx, SNAPSHOTS_INDEX_FILE, []);
  const key = (snap) => JSON.stringify([snap.connection_id, snap.profile, snap.snapshot_id]);
  const byId = new Map(localList.map((s) => [key(s), s]));
  const reachable = targets.filter((t) => t.reachable);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, reachable.length) }, async () => {
    while (cursor < reachable.length) {
      const target = reachable[cursor++];
      try {
        const res = await host.requestProfile(
          resolveRouteArg(target.route),
          "plugin.fleet-model-matrix.list_snapshots",
          { profile: target.targetProfile },
          8e3
        );
        for (const snap of res?.snapshots ?? []) {
          if (snap.profile !== target.targetProfile || !snap.snapshot_id) continue;
          const routed = { ...snap, connection_id: target.connectionId, handle: target.handle, tier: "A" };
          byId.set(key(routed), routed);
        }
      } catch {
      }
    }
  }));
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
function loadTargetGroups(ctx) {
  return ctx.storage.get(TARGET_GROUPS_STORAGE_KEY, []);
}
function saveTargetGroups(ctx, groups) {
  ctx.storage.set(TARGET_GROUPS_STORAGE_KEY, groups);
}
function setStoredActivePackName(ctx, name) {
  ctx.storage.set(ACTIVE_PACK_STORAGE_KEY, name);
}
function preserveApiKey(incoming, existing) {
  if (!isPlainObject(existing)) return;
  const existingKey = existing.api_key;
  if (typeof existingKey !== "string" || !existingKey) return;
  const incKey = incoming.api_key;
  if (incKey === void 0 || incKey === null || incKey === "") {
    incoming.api_key = existingKey;
  }
}
function preserveFallbackChainKeys(incoming, existing) {
  if (!Array.isArray(existing)) return;
  const keyByPair = /* @__PURE__ */ new Map();
  for (const item of existing) {
    if (isPlainObject(item) && typeof item.api_key === "string" && item.api_key) {
      const pair = `${String(item.provider ?? "").trim()}::${String(item.model ?? "").trim()}`;
      if (!keyByPair.has(pair)) keyByPair.set(pair, item.api_key);
    }
  }
  for (const item of incoming) {
    if (!isPlainObject(item)) continue;
    const pair = `${String(item.provider ?? "").trim()}::${String(item.model ?? "").trim()}`;
    const existingKey = keyByPair.get(pair);
    if (existingKey && (!item.api_key || item.api_key === "")) {
      item.api_key = existingKey;
    } else if (!existingKey && item.api_key === "") {
      delete item.api_key;
    }
  }
}
function buildTierBSectionCommands(pack, effectiveScope, rawBefore) {
  const commands = [];
  if (effectiveScope.auxiliary) {
    const curAux = isPlainObject(rawBefore.auxiliary) ? deepClone(rawBefore.auxiliary) : {};
    for (const retired of RETIRED_AUX_SLOTS) delete curAux[retired];
    const packAux = deepClone(pack.auxiliary);
    for (const retired of RETIRED_AUX_SLOTS) delete packAux[retired];
    const nextAux = pack.merge_mode.auxiliary === "replace" ? {} : curAux;
    for (const gk of AUX_GLOBAL_KEYS) {
      if (gk in packAux && packAux[gk] !== void 0) {
        nextAux[gk] = packAux[gk];
      } else if (pack.merge_mode.auxiliary === "replace" && gk in curAux) {
        nextAux[gk] = curAux[gk];
      }
    }
    for (const [slotKey, slotVal] of Object.entries(packAux)) {
      if (AUX_GLOBAL_KEYS.has(slotKey) || !isPlainObject(slotVal)) continue;
      const existingSlot = isPlainObject(curAux[slotKey]) ? curAux[slotKey] : void 0;
      const mergedSlot = pack.merge_mode.auxiliary === "patch" && existingSlot ? { ...deepClone(existingSlot) } : {};
      for (const [k, v] of Object.entries(slotVal)) {
        if (k === "api_key" && (v === "" || v === null || v === void 0)) continue;
        if (v !== void 0) mergedSlot[k] = deepClone(v);
      }
      preserveApiKey(mergedSlot, existingSlot);
      if (Array.isArray(mergedSlot.fallback_chain) && existingSlot) {
        preserveFallbackChainKeys(mergedSlot.fallback_chain, existingSlot.fallback_chain);
      }
      if (mergedSlot.api_key === "") delete mergedSlot.api_key;
      nextAux[slotKey] = mergedSlot;
    }
    commands.push({ key: "auxiliary", value: nextAux, force: true });
  }
  if (effectiveScope.delegation) {
    const curDel = isPlainObject(rawBefore.delegation) ? deepClone(rawBefore.delegation) : {};
    const d = deepClone(pack.delegation);
    const nextDel = { ...curDel };
    for (const [k, v] of Object.entries(d)) {
      if (k === "backends") continue;
      if (k === "api_key" && (v === "" || v === null || v === void 0)) continue;
      if (k === "provider" && v === "auto") {
        nextDel.provider = "";
        continue;
      }
      if (v !== void 0) nextDel[k] = deepClone(v);
    }
    preserveApiKey(nextDel, curDel);
    if (Array.isArray(nextDel.fallback_providers)) {
      preserveFallbackChainKeys(nextDel.fallback_providers, curDel.fallback_providers);
    }
    const curBackends = isPlainObject(curDel.backends) ? deepClone(curDel.backends) : {};
    const incBackends = isPlainObject(d.backends) ? d.backends : {};
    if (isPlainObject(incBackends.model_map)) {
      const curMM = isPlainObject(curBackends.model_map) ? curBackends.model_map : {};
      const incMM = deepClone(incBackends.model_map);
      const curOpts = Array.isArray(curMM.options) ? curMM.options : [];
      const secretByRoute = /* @__PURE__ */ new Map();
      for (const bo of curOpts) {
        if (isPlainObject(bo) && typeof bo.name === "string") secretByRoute.set(bo.name, bo);
      }
      const incOpts = Array.isArray(incMM.options) ? incMM.options : [];
      for (const opt of incOpts) {
        if (!isPlainObject(opt)) continue;
        const ex = typeof opt.name === "string" ? secretByRoute.get(opt.name) : void 0;
        preserveApiKey(opt, ex);
        if (opt.api_key === "") delete opt.api_key;
        if (Array.isArray(opt.fallback_providers) && ex) {
          preserveFallbackChainKeys(opt.fallback_providers, ex.fallback_providers);
        }
      }
      if (pack.merge_mode.delegation === "patch") {
        const incNames = new Set(incOpts.filter(isPlainObject).map((o) => String(o.name ?? "")));
        const kept = curOpts.filter((o) => isPlainObject(o) && !incNames.has(String(o.name ?? "")));
        incMM.options = [...kept, ...incOpts];
      }
      curBackends.model_map = incMM;
    }
    if (isPlainObject(incBackends.profile_routes)) {
      curBackends.profile_routes = deepClone(incBackends.profile_routes);
    }
    nextDel.backends = curBackends;
    commands.push({ key: "delegation", value: nextDel, force: true });
  }
  if (effectiveScope.moa) {
    const curMoa = isPlainObject(rawBefore.moa) ? deepClone(rawBefore.moa) : {};
    const nextMoa = { ...curMoa };
    const nextPresets = pack.merge_mode.moa === "patch" && isPlainObject(curMoa.presets) ? { ...deepClone(curMoa.presets), ...deepClone(pack.moa.presets) } : deepClone(pack.moa.presets);
    nextMoa.default_preset = pack.moa.default_preset;
    nextMoa.active_preset = pack.moa.active_preset;
    nextMoa.privacy_filter = pack.moa.privacy_filter;
    nextMoa.presets = nextPresets;
    Object.assign(nextMoa, buildFlattenedMoaFields({ ...pack.moa, presets: nextPresets }));
    commands.push({ key: "moa", value: nextMoa, force: true });
  }
  if (effectiveScope.model && pack.model) {
    const curM = isPlainObject(rawBefore.model) ? deepClone(rawBefore.model) : {};
    const nextM = pack.merge_mode.model === "replace" ? deepClone(pack.model) : { ...curM, ...deepClone(pack.model) };
    preserveApiKey(nextM, curM);
    if (nextM.api_key === "") delete nextM.api_key;
    commands.push({ key: "model", value: nextM, force: true });
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    const nextFb = deepClone(stripSecrets(pack.fallback_providers));
    preserveFallbackChainKeys(nextFb, rawBefore.fallback_providers);
    commands.push({ key: "fallback_providers", value: nextFb, force: true });
  }
  if (effectiveScope.providers && pack.providers) {
    const curP = isPlainObject(rawBefore.providers) ? deepClone(rawBefore.providers) : {};
    const cleanStubs = sanitizeProviderStubs(pack.providers) ?? {};
    const nextP = pack.merge_mode.providers === "replace" ? {} : curP;
    for (const [slug, stub] of Object.entries(cleanStubs)) {
      const ex = isPlainObject(curP[slug]) ? curP[slug] : void 0;
      const merged = pack.merge_mode.providers === "patch" && ex ? { ...deepClone(ex), ...deepClone(stub) } : deepClone(stub);
      preserveApiKey(merged, ex);
      if (merged.api_key === "") delete merged.api_key;
      nextP[slug] = merged;
    }
    commands.push({ key: "providers", value: nextP, force: true });
  }
  return commands;
}
var TIER_B_PLANES = ["auxiliary", "delegation", "moa", "model", "fallback_providers", "providers"];
var TIER_B_FOREGROUND = { spawnPriority: "foreground" };
var SAFE_CONFIG_SEGMENT = /^[A-Za-z0-9_-]+$/;
function tierBRouteMatches(target) {
  return target.route.connectionId === target.connectionId && target.route.targetProfile === target.targetProfile;
}
function settingsMatch(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => settingsMatch(v, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(
      (k) => Object.hasOwn(b, k) && settingsMatch(a[k], b[k])
    );
  }
  return false;
}
function protectedConfigKey(key) {
  const leaf = key.toLowerCase().replaceAll("-", "_");
  return PRESERVED_SECRET_FIELDS.has(leaf) || /^(?:key|apikey|passwd|authorization|bearer|jwt|headers|key_env|api_key_env)$/.test(leaf) || /_(?:key|token|secret|password)$/.test(leaf);
}
function hasProtectedConfig(value) {
  if (Array.isArray(value)) return value.some(hasProtectedConfig);
  if (isPlainObject(value)) {
    return Object.entries(value).some(([key, child]) => protectedConfigKey(key) || hasProtectedConfig(child));
  }
  return typeof value === "string" && /\*{3}|\[redacted|⟨redacted|\$\{|^[^\s]{4}\.\.\.[^\s]{4}$|:\/\/[^/\s]+@|[?&](?:[^=&]*key|[^=&]*token|[^=&]*secret|password)=/i.test(value);
}
function validTierBPath(key) {
  const [plane, ...parts] = key.split(".");
  return TIER_B_PLANES.includes(plane) && parts.every((part) => SAFE_CONFIG_SEGMENT.test(part) && !protectedConfigKey(part) && !["__proto__", "constructor", "prototype"].includes(part));
}
function planTierBChanges(key, before, after) {
  if (settingsMatch(before, after)) return [];
  const leaf = key.split(".").at(-1) ?? "";
  if (protectedConfigKey(leaf) && (before === "" || before == null) && (after === "" || after == null)) return [];
  if (validTierBPath(key) && !hasProtectedConfig(before) && !hasProtectedConfig(after)) {
    return [{ key, before, after }];
  }
  if (validTierBPath(key) && isPlainObject(before) && isPlainObject(after) && settingsMatch(before.provider, after.provider) && settingsMatch(before.base_url, after.base_url)) {
    const keys = /* @__PURE__ */ new Set([...Object.keys(before), ...Object.keys(after)]);
    if ([...keys].every((part) => SAFE_CONFIG_SEGMENT.test(part))) {
      return [...keys].flatMap((part) => planTierBChanges(`${key}.${part}`, before[part], after[part]));
    }
  }
  throw new Error(`Tier B cannot safely change ${key} because it contains credentials or redacted values.`);
}
function tierBValueAt(config, key) {
  let value = config;
  for (const part of key.split(".")) {
    if (!isPlainObject(value) || !Object.hasOwn(value, part)) return void 0;
    value = value[part];
  }
  return value;
}
function tierBAddressIsUnambiguous(config, key) {
  let value = config;
  for (const part of key.split(".")) {
    if (!isPlainObject(value) || Object.keys(value).some((k) => k.startsWith(`${part}.`))) return false;
    value = Object.hasOwn(value, part) ? value[part] : void 0;
  }
  return true;
}
async function readTierBRevision(target) {
  const res = await host.requestProfile(
    resolveRouteArg(target.route),
    "config.get",
    { key: "mtime", profile: target.targetProfile },
    15e3,
    TIER_B_FOREGROUND
  );
  if (typeof res?.mtime !== "number" || !Number.isFinite(res.mtime) || res.mtime < 0) {
    throw new Error("Target config revision could not be read.");
  }
  return res.mtime;
}
async function readTierBState(target, checkProjection = false) {
  const mtime = await readTierBRevision(target);
  const route = resolveRouteArg(target.route);
  const res = await host.requestProfile(
    route,
    "config.get",
    { key: "full", profile: target.targetProfile },
    25e3,
    TIER_B_FOREGROUND
  );
  const config = res?.config;
  if (!isPlainObject(config)) throw new Error("Target config could not be read.");
  if (checkProjection && !TIER_B_PLANES.some((plane) => Object.hasOwn(config, plane))) {
    const legacy = await host.requestProfile(
      route,
      "config.get",
      { key: "provider", profile: target.targetProfile },
      15e3,
      TIER_B_FOREGROUND
    ).catch(() => null);
    if (typeof legacy?.provider !== "string") throw new Error("Tier B requires a complete target config read.");
  }
  if (await readTierBRevision(target) !== mtime) throw new Error("Target config changed during readback. Refresh and retry.");
  return { config, mtime };
}
function tierBCliArgs(route, key, value) {
  if (!validTierBPath(key) || hasProtectedConfig(value)) throw new Error(`Unsafe Tier-B config path ${key}.`);
  const prefix = ["-p", route.targetProfile, "config"];
  if (value === void 0) return [...prefix, "unset", key];
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  return [...prefix, "set", "--force", ...serialized.startsWith("-") ? ["--"] : [], key, serialized];
}
async function applyTierBChanges(target, changes, state, direction) {
  const commands = changes.map((change) => {
    const before = direction === "push" ? change.before : change.after;
    const after = direction === "push" ? change.after : change.before;
    return { key: change.key, before, after, argv: tierBCliArgs(target.route, change.key, after) };
  });
  for (const command of commands) {
    const plane = command.key.split(".")[0];
    const fresh = await readTierBState(target, true);
    if (fresh.mtime !== state.mtime || !settingsMatch(fresh.config[plane], state.config[plane])) {
      throw new Error(`Target config changed before writing ${command.key}.`);
    }
    state = fresh;
    const current = tierBValueAt(state.config, command.key);
    if (settingsMatch(current, command.after)) continue;
    if (!settingsMatch(current, command.before) || !tierBAddressIsUnambiguous(state.config, command.key)) {
      throw new Error(`Target config changed before writing ${command.key}.`);
    }
    let result;
    try {
      result = await host.requestProfile(
        resolveRouteArg(target.route),
        "cli.exec",
        { argv: command.argv, timeout: 25 },
        3e4,
        TIER_B_FOREGROUND
      );
    } catch {
      throw new Error(`Tier-B CLI write for ${command.key} did not return a result.`);
    }
    if (result?.blocked || result?.code !== 0) throw new Error(`Tier-B CLI refused the write for ${command.key}.`);
    state = await readTierBState(target, true);
    if (!settingsMatch(tierBValueAt(state.config, command.key), command.after)) {
      throw new Error(`Readback verification failed for ${command.key}.`);
    }
  }
  if (commands.some((c) => !settingsMatch(tierBValueAt(state.config, c.key), c.after))) {
    throw new Error(`Config changed before ${direction} verification.`);
  }
  return state;
}
async function previewTargetChanges(inspection, pack, decision) {
  const { pack: proposed, effectiveScope } = computeTargetPackView(pack, decision);
  if (!Object.values(effectiveScope).some(Boolean)) return [];
  if (inspection.tier === "B") {
    const diff = buildStructuralDiff(inspection.rawConfig, proposed, effectiveScope);
    return [...diff.changed, ...diff.added, ...diff.removed];
  }
  const target = inspection.target;
  const release = await retainRouteSocket(target.route, { spawnPriority: "foreground" });
  try {
    const result = await host.requestProfile(resolveRouteArg(target.route), "plugin.fleet-model-matrix.preview_pack", {
      profile: target.targetProfile,
      pack: proposed,
      scope: effectiveScope,
      merge_mode: proposed.merge_mode
    }, 15e3, { spawnPriority: "foreground" });
    if (!result?.ok || !result.diff) {
      throw new Error(result?.detail || result?.managed_error || result?.issues?.[0]?.message || "Could not preview changes. Refresh the agent and try again.");
    }
    if (!Number.isFinite(result.mtime) || result.mtime !== inspection.mtime) {
      throw new Error("Settings changed since the last scan. Refresh agents before applying.");
    }
    const rows = [];
    for (const kind of ["changed", "added", "removed"]) {
      for (const row of result.diff[kind]) {
        rows.push({
          plane: row.section,
          path: row.path,
          kind,
          before: stripSecrets(row.before),
          after: stripSecrets(row.after)
        });
      }
    }
    if (rows.length !== result.diff.total_changes) throw new Error("Incomplete change preview. Refresh agents.");
    return rows;
  } finally {
    release();
  }
}
async function pushPackToTarget(ctx, inspection, pack, decision, opts) {
  const target = inspection.target;
  if (!decision.selected) {
    return { targetKey: target.key, handle: target.handle, status: "skipped", message: "Not selected" };
  }
  if (!inspection.ok) {
    return { targetKey: target.key, handle: target.handle, status: "error", message: inspection.error || "Target offline" };
  }
  const { pack: targetPack, effectiveScope } = computeTargetPackView(pack, decision);
  const blocker = evaluateTargetPreflight(
    inspection,
    pack,
    inspection.availableProfilesOnMachine,
    decision,
    opts
  ).find((issue) => issue.severity === "error");
  if (blocker) {
    return { targetKey: target.key, handle: target.handle, status: "error", message: blocker.message };
  }
  const enabledPlanes = Object.keys(effectiveScope).filter((p) => effectiveScope[p]);
  if (enabledPlanes.length === 0) {
    return { targetKey: target.key, handle: target.handle, status: "skipped", message: "All planes skipped for this target" };
  }
  const routeArg = resolveRouteArg(target.route);
  const release = await retainRouteSocket(target.route, { spawnPriority: "foreground" });
  try {
    let enabledPlugins = [];
    if (opts?.autoEnablePlugins === true) {
      const requiredPlugins = detectRequiredPluginsForPack(
        targetPack,
        effectiveScope,
        opts?.sourcePlugins ?? []
      );
      if (requiredPlugins.length > 0) {
        enabledPlugins = await ensureRequiredPluginsOnTarget(target.route, requiredPlugins);
      }
    }
    let expectedMtime = inspection.mtime;
    if (enabledPlugins.length > 0) {
      if (inspection.tier === "A") {
        const refreshed = await host.requestProfile(
          routeArg,
          "plugin.fleet-model-matrix.inspect_profile",
          { profile: target.targetProfile },
          1e4,
          { spawnPriority: "foreground" }
        );
        if (refreshed?.ok !== true || refreshed.profile !== target.targetProfile || typeof refreshed.mtime !== "number" || !Number.isFinite(refreshed.mtime) || refreshed.managed || enabledPlanes.some(
          (plane) => !Object.hasOwn(refreshed, plane) || !settingsMatch(stripSecrets(refreshed[plane]), inspection.rawConfig[plane]) || Array.isArray(refreshed.locked_sections) && refreshed.locked_sections.includes(plane)
        )) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: "conflict",
            tier: "A",
            message: "Could not confirm the reviewed settings after plugin activation. Refresh agents."
          };
        }
        if (enabledPlugins.includes("advanced-delegation") && refreshed.advanced_delegation_active !== true) {
          throw new Error("Advanced delegation is not active yet. Reload the agent and try again.");
        }
        expectedMtime = refreshed.mtime;
      } else {
        expectedMtime = (await readTierBState(target, true)).mtime;
      }
    }
    const syncedMsg = enabledPlugins.length > 0 ? `Synced (enabled ${enabledPlugins.join(", ")})` : "Synced";
    if (inspection.tier === "A") {
      try {
        const res = await host.requestProfile(
          routeArg,
          "plugin.fleet-model-matrix.apply_pack",
          {
            profile: target.targetProfile,
            pack: targetPack,
            expected_mtime: expectedMtime,
            merge_mode: targetPack.merge_mode,
            scope: effectiveScope,
            dry_run: false,
            snapshot_label: `Pre-push: ${targetPack.title || targetPack.name}`
          },
          45e3,
          { spawnPriority: "foreground" }
        );
        if (res?.ok && res.verified === true) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: "verified",
            tier: "A",
            verified: true,
            snapshotId: res.snapshot_id,
            newMtime: res.new_mtime,
            verifiedChanges: res.verified_diff?.total_changes ?? 0,
            enabledPlugins,
            message: syncedMsg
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
          message: res?.detail || "The agent did not verify the write. Refresh and compare before retrying."
        };
      } catch (err) {
        return {
          targetKey: target.key,
          handle: target.handle,
          status: "error",
          tier: "A",
          message: err instanceof Error ? err.message : String(err)
        };
      }
    }
    if (!tierBRouteMatches(target)) throw new Error("Tier-B route does not match the selected target.");
    const live = await readTierBState(target, true);
    const drifted = enabledPlanes.some((plane) => !settingsMatch(
      stripSecrets(live.config[plane]),
      stripSecrets(inspection.rawConfig[plane])
    ));
    if (live.mtime !== expectedMtime || drifted) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: "conflict",
        tier: "B",
        message: "Target config changed since preview. Refresh and retry."
      };
    }
    const commands = buildTierBSectionCommands(targetPack, effectiveScope, live.config);
    const changes = commands.flatMap(({ key, value }) => planTierBChanges(key, live.config[key], value));
    if (changes.length === 0) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: "skipped",
        tier: "B",
        message: "Target already matches the selected settings."
      };
    }
    const snapshotId = `snap_${(/* @__PURE__ */ new Date()).toISOString().replace(/[-:.]/g, "").slice(0, 15)}_${randomUuid().slice(0, 6)}`;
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
      mtime_before: live.mtime,
      sections: {},
      had_keys: [...new Set(changes.map((change) => change.key.split(".")[0]))],
      tier_b_changes: changes
    };
    await saveClientSnapshot(ctx, snap);
    try {
      const after = await applyTierBChanges(target, changes, live, "push");
      const remainingDiff = buildStructuralDiff(after.config, targetPack, effectiveScope);
      if (remainingDiff.total_changes > 0) {
        throw new Error(`Readback verification found ${remainingDiff.total_changes} remaining difference(s).`);
      }
      return {
        targetKey: target.key,
        handle: target.handle,
        status: "verified",
        tier: "B",
        verified: true,
        snapshotId,
        newMtime: after.mtime,
        verifiedChanges: 0,
        enabledPlugins,
        message: syncedMsg
      };
    } catch (err) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: "error",
        tier: "B",
        verified: false,
        snapshotId,
        message: `${err instanceof Error ? err.message : "Tier-B push failed."} Some changes may have been written. Snapshot ${snapshotId} is available for rollback.`
      };
    }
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
async function pushPackToFleet(ctx, inspections, pack, decisions, onProgress, opts) {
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
          const availableProfilesOnMachine = inspections.filter((other) => other.target.connectionId === insp.target.connectionId).map((other) => other.target.targetProfile);
          const outcome = await pushPackToTarget(
            ctx,
            { ...insp, availableProfilesOnMachine },
            pack,
            decisions[insp.target.key],
            opts
          ).catch((err) => ({
            targetKey: insp.target.key,
            handle: insp.target.handle,
            status: "error",
            message: err instanceof Error ? err.message : String(err)
          }));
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
  if (!snapshot.connection_id) {
    return { ok: false, message: "This snapshot does not identify its original connection." };
  }
  const matches = targets.filter(
    (t) => t.connectionId === snapshot.connection_id && t.targetProfile === snapshot.profile
  );
  if (matches.length !== 1) {
    const problem = matches.length === 0 ? "is absent" : "has multiple matching routes";
    return { ok: false, message: `The original target for profile "${snapshot.profile}" ${problem}.` };
  }
  const target = matches[0];
  if (!target.reachable || !tierBRouteMatches(target)) {
    return { ok: false, message: "The original snapshot target is unavailable." };
  }
  let release = () => {
  };
  let restoreStarted = false;
  try {
    release = await retainRouteSocket(target.route, TIER_B_FOREGROUND);
    if (snapshot.tier === "A") {
      const res = await host.requestProfile(
        resolveRouteArg(target.route),
        "plugin.fleet-model-matrix.rollback_snapshot",
        { profile: target.targetProfile, snapshot_id: snapshot.snapshot_id },
        3e4,
        TIER_B_FOREGROUND
      );
      if (res?.ok === true && res.verified === true) {
        return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id}.` };
      }
      return { ok: false, message: res?.detail || "Target backend did not verify the rollback." };
    }
    const changes = snapshot.tier_b_changes;
    if (!Array.isArray(changes) || changes.length === 0 || changes.some(
      (change) => !change || typeof change.key !== "string" || !validTierBPath(change.key) || hasProtectedConfig(change.before) || hasProtectedConfig(change.after) || settingsMatch(change.before, change.after)
    )) {
      return { ok: false, message: "This Tier-B snapshot lacks safe before-and-after values for rollback." };
    }
    const state = await readTierBState(target, true);
    for (const change of changes) {
      const current = tierBValueAt(state.config, change.key);
      if (!settingsMatch(current, change.before) && !settingsMatch(current, change.after)) {
        return { ok: false, message: `Cannot restore ${change.key} because it changed after the snapshot.` };
      }
    }
    restoreStarted = true;
    await applyTierBChanges(target, [...changes].reverse(), state, "rollback");
    return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id} and verified the settings.` };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Rollback failed.";
    return { ok: false, message: restoreStarted ? `${message} Some changes may have been restored.` : message };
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
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleRow
} from "@hermes/plugin-sdk";
import { useMemo as useMemo2, useState as useState2 } from "react";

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
  return /* @__PURE__ */ jsxs("div", { className: "fmm-picker-row flex min-w-0 max-w-full items-center gap-1.5", children: [
    /* @__PURE__ */ jsxs(DropdownMenu, { onOpenChange: setOpen, open, children: [
      /* @__PURE__ */ jsx(DropdownMenuTrigger, { asChild: true, children: /* @__PURE__ */ jsxs(
        "button",
        {
          "aria-label": label || "Select model",
          className: "fmm-slot-trigger",
          title: isAuto ? void 0 : `${provider} / ${model}`,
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
  simpleMode = false,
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
  const [slotFilter, setSlotFilter] = useState2("configured");
  const [showGlobalOpts, setShowGlobalOpts] = useState2(
    () => Boolean(
      auxiliary.transient_retries !== void 0 && auxiliary.transient_retries !== 2 || auxiliary.free_only || auxiliary.openrouter_model && auxiliary.openrouter_model.trim() !== ""
    )
  );
  const pluginSlots = getAuxPluginSlots(auxiliary);
  const isSlotConfigured = (slotKey) => {
    const raw = auxiliary[slotKey];
    if (!isPlainObject(raw)) return false;
    const prov = typeof raw.provider === "string" ? raw.provider.trim().toLowerCase() : "";
    return Boolean(prov && prov !== "auto");
  };
  const configuredBuiltinCount = useMemo2(
    () => BUILTIN_AUX_SLOTS.filter((s) => isSlotConfigured(s)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auxiliary]
  );
  const configuredTotal = configuredBuiltinCount + pluginSlots.filter((s) => isSlotConfigured(s)).length;
  const effectiveFilter = configuredTotal === 0 ? "all" : slotFilter;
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
            !simpleMode ? /* @__PURE__ */ jsx2(
              Button2,
              {
                "aria-label": `Configure ${meta.label} options`,
                onClick: () => setExpandedSlot(isOpen ? null : slotKey),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx2(DisclosureCaret, { open: isOpen })
              }
            ) : null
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
      !simpleMode && isOpen ? /* @__PURE__ */ jsxs2("div", { className: "mt-2 grid gap-3 pb-2 pl-2 sm:grid-cols-2 lg:grid-cols-3", children: [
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
        /* @__PURE__ */ jsx2(
          SegmentedControl,
          {
            onChange: (v) => setSlotFilter(v),
            options: [
              { id: "configured", label: `Configured (${configuredTotal})` },
              { id: "all", label: `All Slots (${BUILTIN_AUX_SLOTS.length + pluginSlots.length})` }
            ],
            sizing: "content",
            value: effectiveFilter
          }
        ),
        !simpleMode ? /* @__PURE__ */ jsxs2(Fragment, { children: [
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
                /* @__PURE__ */ jsx2("span", { children: "Set all unpinned\u2026" })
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
                /* @__PURE__ */ jsx2("span", { children: "Assign side-jobs\u2026" })
              ]
            }
          )
        ] }) : null
      ] }),
      /* @__PURE__ */ jsxs2(Button2, { disabled, onClick: resetAllToAuto, size: "xs", type: "button", variant: "ghost", children: [
        /* @__PURE__ */ jsx2(Codicon2, { name: "discard", size: "0.8rem" }),
        /* @__PURE__ */ jsx2("span", { children: "Reset all to Auto" })
      ] })
    ] }),
    AUX_CATEGORIES.map((cat) => {
      const visibleSlots = effectiveFilter === "configured" ? cat.slots.filter((s) => isSlotConfigured(s)) : cat.slots;
      if (visibleSlots.length === 0) return null;
      return /* @__PURE__ */ jsxs2("div", { className: "fmm-section", children: [
        /* @__PURE__ */ jsxs2("div", { className: "fmm-section-head", children: [
          /* @__PURE__ */ jsx2("h3", { className: "fmm-section-title", children: cat.label }),
          /* @__PURE__ */ jsxs2("span", { className: "fmm-signal", children: [
            visibleSlots.length,
            " ",
            visibleSlots.length === 1 ? "slot" : "slots"
          ] })
        ] }),
        /* @__PURE__ */ jsx2("div", { className: "fmm-flat-group", children: visibleSlots.map((slot) => renderSlotRow(slot, false)) })
      ] }, cat.id);
    }),
    effectiveFilter === "configured" && configuredBuiltinCount < BUILTIN_AUX_SLOTS.length ? /* @__PURE__ */ jsx2("div", { className: "mb-4", children: /* @__PURE__ */ jsxs2(Button2, { onClick: () => setSlotFilter("all"), size: "xs", type: "button", variant: "ghost", children: [
      /* @__PURE__ */ jsx2(Codicon2, { name: "add", size: "0.8rem" }),
      /* @__PURE__ */ jsxs2("span", { children: [
        "Show ",
        BUILTIN_AUX_SLOTS.length - configuredBuiltinCount,
        " more built-in Auto slot(s)"
      ] })
    ] }) }) : null,
    pluginSlots.length > 0 || !simpleMode && (effectiveFilter === "all" || showAddPluginSlot) ? /* @__PURE__ */ jsxs2("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs2("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsx2("h3", { className: "fmm-section-title", children: "Plugin Auxiliary Tasks" }),
        !simpleMode ? /* @__PURE__ */ jsxs2(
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
        ) : null
      ] }),
      !simpleMode && showAddPluginSlot ? /* @__PURE__ */ jsxs2("div", { className: "fmm-toolbar-strip", children: [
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
      pluginSlots.length > 0 ? /* @__PURE__ */ jsx2("div", { className: "fmm-flat-group", children: pluginSlots.map((slot) => renderSlotRow(slot, true)) }) : /* @__PURE__ */ jsx2("div", { className: "fmm-flat-group", children: /* @__PURE__ */ jsx2("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx2("span", { className: "text-xs text-muted-foreground", children: "No custom plugin auxiliary slots configured." }) }) })
    ] }) : null,
    !simpleMode ? /* @__PURE__ */ jsxs2("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsx2("div", { className: "fmm-section-head", children: /* @__PURE__ */ jsxs2(
        Button2,
        {
          onClick: () => setShowGlobalOpts((v) => !v),
          size: "xs",
          type: "button",
          variant: "ghost",
          children: [
            /* @__PURE__ */ jsx2(DisclosureCaret, { open: showGlobalOpts }),
            /* @__PURE__ */ jsx2("span", { children: "Global Retry & Fallback Options" })
          ]
        }
      ) }),
      showGlobalOpts ? /* @__PURE__ */ jsxs2("div", { className: "fmm-flat-group", children: [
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
      ] }) : null
    ] }) : null,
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
  SegmentedControl as SegmentedControl2,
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
  simpleMode = false,
  onChange
}) {
  const [newPresetName, setNewPresetName] = useState3("");
  const [showPresetModal, setShowPresetModal] = useState3(false);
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
          SegmentedControl2,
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
      !simpleMode ? /* @__PURE__ */ jsxs3("div", { className: "fmm-section", children: [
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
      ] }) : null,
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
            !simpleMode ? /* @__PURE__ */ jsx3("th", { children: "Tier / Daybreak" }) : null,
            /* @__PURE__ */ jsx3("th", {})
          ] }) }),
          /* @__PURE__ */ jsx3("tbody", { children: modelMap.options.length === 0 ? /* @__PURE__ */ jsx3("tr", { children: /* @__PURE__ */ jsx3("td", { className: "text-xs text-muted-foreground", colSpan: simpleMode ? 4 : 5, children: "No routes configured yet. Click Add Route to define named subagent options." }) }) : modelMap.options.map((opt, idx) => {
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
              !simpleMode ? /* @__PURE__ */ jsx3("td", { children: /* @__PURE__ */ jsxs3("div", { className: "flex flex-wrap items-center gap-1.5", children: [
                /* @__PURE__ */ jsxs3(
                  Select2,
                  {
                    disabled,
                    onValueChange: (v) => updateRoute(idx, { service_tier: v === "none" ? "" : v }),
                    value: opt.service_tier || "none",
                    children: [
                      /* @__PURE__ */ jsx3(SelectTrigger2, { className: "fmm-tier-select", size: "sm", children: /* @__PURE__ */ jsx3(SelectValue2, { placeholder: "Tier" }) }),
                      /* @__PURE__ */ jsxs3(SelectContent2, { children: [
                        /* @__PURE__ */ jsx3(SelectItem2, { value: "none", children: "Auto" }),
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
              ] }) }) : null,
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
    !simpleMode ? /* @__PURE__ */ jsxs3("div", { className: "fmm-section", children: [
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
    ] }) : null,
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
    ] }) })
  ] });
}

// src-desktop/components/MoaEditor.tsx
import {
  Badge as Badge4,
  Button as Button4,
  Codicon as Codicon4,
  Dialog as Dialog3,
  DialogContent as DialogContent3,
  DialogDescription as DialogDescription3,
  DialogFooter as DialogFooter3,
  DialogHeader as DialogHeader3,
  DialogTitle as DialogTitle3,
  Input as Input3,
  ListRow as ListRow3,
  SegmentedControl as SegmentedControl3,
  Select as Select3,
  SelectContent as SelectContent3,
  SelectItem as SelectItem3,
  SelectTrigger as SelectTrigger3,
  SelectValue as SelectValue3,
  Switch,
  ToggleRow as ToggleRow3
} from "@hermes/plugin-sdk";
import { useState as useState4 } from "react";
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
function MoaEditor({
  moa,
  disabled = false,
  ownerConnectionId,
  profile,
  simpleMode = false,
  onChange
}) {
  const presetNames = Object.keys(moa.presets);
  const [selectedName, setSelectedName] = useState4(moa.default_preset || presetNames[0] || "default");
  const [newPresetOpen, setNewPresetOpen] = useState4(false);
  const [newPresetName, setNewPresetName] = useState4("");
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
  return /* @__PURE__ */ jsxs4("div", { children: [
    /* @__PURE__ */ jsxs4("div", { className: "fmm-toolbar-strip", children: [
      /* @__PURE__ */ jsxs4("div", { className: "flex flex-wrap items-center gap-1.5", children: [
        /* @__PURE__ */ jsx4("span", { className: "fmm-signal mr-1", children: "MoA Presets" }),
        presetNames.map((name) => {
          const isSel = name === activeName;
          const isDef = moa.default_preset === name;
          return /* @__PURE__ */ jsxs4(
            "button",
            {
              className: "fmm-scope-chip",
              "data-active": isSel ? "true" : "false",
              onClick: () => setSelectedName(name),
              type: "button",
              children: [
                /* @__PURE__ */ jsx4("span", { className: "fmm-mono", children: name }),
                isDef ? /* @__PURE__ */ jsx4(Badge4, { size: "xs", variant: "default", children: "Default" }) : null,
                !moa.presets[name]?.enabled ? /* @__PURE__ */ jsx4(Badge4, { size: "xs", variant: "muted", children: "Off" }) : null
              ]
            },
            name
          );
        })
      ] }),
      /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-1.5", children: [
        simpleMode && moa.default_preset !== activeName ? /* @__PURE__ */ jsx4(
          Button4,
          {
            disabled,
            onClick: () => onChange({ ...moa, default_preset: activeName }),
            size: "xs",
            type: "button",
            variant: "outline",
            children: "Set as Default"
          }
        ) : null,
        /* @__PURE__ */ jsxs4(Button4, { disabled, onClick: () => setNewPresetOpen(true), size: "xs", type: "button", variant: "outline", children: [
          /* @__PURE__ */ jsx4(Codicon4, { name: "add", size: "0.8rem" }),
          /* @__PURE__ */ jsx4("span", { children: "New Preset" })
        ] }),
        presetNames.length > 1 ? /* @__PURE__ */ jsx4(
          Button4,
          {
            disabled,
            onClick: () => deletePreset(activeName),
            size: "xs",
            type: "button",
            variant: "ghost",
            children: /* @__PURE__ */ jsx4(Codicon4, { name: "trash", size: "0.8rem" })
          }
        ) : null
      ] })
    ] }),
    !simpleMode ? /* @__PURE__ */ jsxs4("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs4("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs4("h3", { className: "fmm-section-title", children: [
          "Preset \xB7 ",
          activeName
        ] }),
        /* @__PURE__ */ jsx4("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ jsx4(
          Button4,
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
      /* @__PURE__ */ jsxs4("div", { className: "fmm-flat-group", children: [
        /* @__PURE__ */ jsx4("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx4("div", { className: "w-full", children: /* @__PURE__ */ jsx4(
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
        /* @__PURE__ */ jsx4("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx4("div", { className: "w-full", children: /* @__PURE__ */ jsx4(
          ListRow3,
          {
            action: /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx4(
                SegmentedControl3,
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
              fanoutMode === "every_n" ? /* @__PURE__ */ jsx4(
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
        /* @__PURE__ */ jsx4("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx4("div", { className: "w-full", children: /* @__PURE__ */ jsx4(
          ListRow3,
          {
            action: /* @__PURE__ */ jsx4(
              SegmentedControl3,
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
        /* @__PURE__ */ jsx4("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx4("div", { className: "w-full", children: /* @__PURE__ */ jsx4(
          ListRow3,
          {
            action: /* @__PURE__ */ jsxs4("div", { className: "flex flex-wrap items-center gap-2", children: [
              /* @__PURE__ */ jsxs4(
                Select3,
                {
                  disabled,
                  onValueChange: (val) => updatePreset({ degraded_reference_policy: val }),
                  value: currentPreset.degraded_reference_policy ?? "loud",
                  children: [
                    /* @__PURE__ */ jsx4(SelectTrigger3, { className: "w-36", size: "sm", children: /* @__PURE__ */ jsx4(SelectValue3, {}) }),
                    /* @__PURE__ */ jsxs4(SelectContent3, { children: [
                      /* @__PURE__ */ jsx4(SelectItem3, { value: "loud", children: "Loud (warn)" }),
                      /* @__PURE__ */ jsx4(SelectItem3, { value: "silent", children: "Silent (skip)" })
                    ] })
                  ]
                }
              ),
              /* @__PURE__ */ jsx4(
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
    ] }) : null,
    /* @__PURE__ */ jsxs4("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs4("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs4("h3", { className: "fmm-section-title", children: [
          "1 \xB7 Reference Advisors (",
          currentPreset.reference_models.length,
          ")"
        ] }),
        /* @__PURE__ */ jsxs4(Button4, { disabled, onClick: addAdvisor, size: "xs", type: "button", variant: "outline", children: [
          /* @__PURE__ */ jsx4(Codicon4, { name: "add", size: "0.8rem" }),
          /* @__PURE__ */ jsx4("span", { children: "Add Advisor" })
        ] })
      ] }),
      /* @__PURE__ */ jsx4("div", { className: "fmm-flat-group", children: currentPreset.reference_models.map((ref, idx) => {
        const recursiveErr = ref.provider.trim().toLowerCase() === "moa";
        return /* @__PURE__ */ jsx4("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs4("div", { className: "flex flex-1 flex-wrap items-center justify-between gap-3", children: [
          /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-3", children: [
            /* @__PURE__ */ jsx4(
              Switch,
              {
                "aria-label": `Enable advisor ${idx + 1}`,
                checked: ref.enabled !== false,
                disabled,
                onCheckedChange: (checked) => updateAdvisor(idx, { enabled: checked })
              }
            ),
            /* @__PURE__ */ jsxs4("div", { children: [
              /* @__PURE__ */ jsxs4("div", { className: "text-sm font-medium", children: [
                "Advisor #",
                idx + 1
              ] }),
              recursiveErr ? /* @__PURE__ */ jsx4("div", { className: "text-xs text-destructive", children: 'Recursive MoA forbidden: provider cannot be "moa".' }) : /* @__PURE__ */ jsxs4("div", { className: "fmm-mono text-xs text-muted-foreground", children: [
                ref.provider || "unset",
                " \xB7 ",
                ref.model || "unset"
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx4(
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
            currentPreset.reference_models.length > 1 ? /* @__PURE__ */ jsx4(
              Button4,
              {
                disabled,
                onClick: () => removeAdvisor(idx),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx4(Codicon4, { name: "trash", size: "0.8rem" })
              }
            ) : null
          ] })
        ] }) }, idx);
      }) }),
      /* @__PURE__ */ jsxs4("div", { className: "fmm-flow-connector", children: [
        /* @__PURE__ */ jsx4("span", { className: "fmm-flow-line" }),
        /* @__PURE__ */ jsx4(Codicon4, { name: "arrow-down", size: "0.85rem" }),
        /* @__PURE__ */ jsx4("span", { children: "Synthesized by Aggregator" })
      ] }),
      /* @__PURE__ */ jsx4("div", { className: "fmm-section-head", children: /* @__PURE__ */ jsx4("h3", { className: "fmm-section-title", children: "2 \xB7 Aggregator Model" }) }),
      /* @__PURE__ */ jsx4("div", { className: "fmm-flat-group", children: /* @__PURE__ */ jsx4("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx4("div", { className: "w-full", children: /* @__PURE__ */ jsx4(
        ListRow3,
        {
          action: /* @__PURE__ */ jsx4(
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
    /* @__PURE__ */ jsx4(Dialog3, { onOpenChange: setNewPresetOpen, open: newPresetOpen, children: /* @__PURE__ */ jsxs4(DialogContent3, { children: [
      /* @__PURE__ */ jsxs4(DialogHeader3, { children: [
        /* @__PURE__ */ jsx4(DialogTitle3, { children: "New MoA Preset" }),
        /* @__PURE__ */ jsx4(DialogDescription3, { children: "Clones the current advisor and aggregator layout into a new key under moa.presets." })
      ] }),
      /* @__PURE__ */ jsx4("div", { className: "py-2", children: /* @__PURE__ */ jsx4(
        Input3,
        {
          onChange: (e) => setNewPresetName(e.target.value),
          placeholder: "e.g. Security, Business Reviews, Vision",
          value: newPresetName
        }
      ) }),
      /* @__PURE__ */ jsxs4(DialogFooter3, { children: [
        /* @__PURE__ */ jsx4(Button4, { onClick: () => setNewPresetOpen(false), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx4(
          Button4,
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

// src-desktop/components/PrimaryModelEditor.tsx
import {
  Badge as Badge5,
  Button as Button5,
  Codicon as Codicon5,
  Input as Input4,
  ListRow as ListRow4,
  PanelSectionLabel,
  Select as Select4,
  SelectContent as SelectContent4,
  SelectItem as SelectItem4,
  SelectTrigger as SelectTrigger4,
  SelectValue as SelectValue4,
  Switch as Switch2
} from "@hermes/plugin-sdk";
import { useState as useState5 } from "react";
import { jsx as jsx5, jsxs as jsxs5 } from "react/jsx-runtime";
var API_MODE_OPTIONS = [
  { value: "__default__", label: "Default API mode" },
  { value: "chat_completions", label: "chat_completions" },
  { value: "anthropic_messages", label: "anthropic_messages" },
  { value: "codex_responses", label: "codex_responses" }
];
function PrimaryModelEditor({
  pack,
  sourceMainModel,
  sourceFallbacks,
  sourceProviders,
  ownerConnectionId,
  profile,
  simpleMode = false,
  onTogglePlane,
  onUpdateModel,
  onUpdateFallbacks,
  onUpdateProviders
}) {
  const [newProviderSlug, setNewProviderSlug] = useState5("");
  const effectiveModel = pack.model ?? (sourceMainModel ? stripSecrets(sourceMainModel) : {});
  const effectiveFallbacks = pack.fallback_providers ?? (Array.isArray(sourceFallbacks) ? deepClone(stripSecrets(sourceFallbacks)) : []);
  const effectiveProviders = pack.providers ?? (sourceProviders ? sanitizeProviderStubs(sourceProviders) ?? {} : {});
  const handleModelChange = (next) => {
    onUpdateModel({
      ...effectiveModel,
      provider: next.provider,
      default: next.model,
      reasoning_effort: next.reasoning_effort ?? effectiveModel.reasoning_effort
    });
  };
  const updateFallbackAt = (idx, patch) => {
    const next = deepClone(effectiveFallbacks);
    next[idx] = { ...next[idx], ...patch };
    onUpdateFallbacks(next);
  };
  const moveFallback = (idx, delta) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= effectiveFallbacks.length) return;
    const next = deepClone(effectiveFallbacks);
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    onUpdateFallbacks(next);
  };
  const removeFallback = (idx) => {
    const next = effectiveFallbacks.filter((_, i) => i !== idx);
    onUpdateFallbacks(next);
  };
  const addFallback = () => {
    const next = [
      ...deepClone(effectiveFallbacks),
      {
        provider: "openai-codex",
        model: "gpt-6.2-sol",
        reasoning_effort: ""
      }
    ];
    onUpdateFallbacks(next);
  };
  const updateProviderStub = (slug, patch) => {
    const next = deepClone(effectiveProviders);
    next[slug] = { ...next[slug] ?? {}, ...patch };
    onUpdateProviders(next);
  };
  const removeProviderStub = (slug) => {
    const next = deepClone(effectiveProviders);
    delete next[slug];
    onUpdateProviders(next);
  };
  const addProviderStub = () => {
    const clean = newProviderSlug.trim().replace(/[^a-zA-Z0-9._-]/g, "-");
    if (!clean || clean in effectiveProviders) return;
    const next = deepClone(effectiveProviders);
    next[clean] = {
      base_url: "",
      api_mode: "",
      key_env: "",
      discover_models: false
    };
    onUpdateProviders(next);
    setNewProviderSlug("");
  };
  const providerEntries = Object.entries(effectiveProviders);
  return /* @__PURE__ */ jsxs5("div", { className: "space-y-6", children: [
    /* @__PURE__ */ jsxs5("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs5("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsx5(PanelSectionLabel, { children: "Primary Agent Model" }),
          /* @__PURE__ */ jsx5(Badge5, { size: "xs", variant: pack.scope.model ? "default" : "muted", children: pack.scope.model ? "Included in push" : "Opt-in \xB7 Off" })
        ] }),
        /* @__PURE__ */ jsxs5("label", { className: "flex cursor-pointer items-center gap-2 text-xs text-muted-foreground", children: [
          /* @__PURE__ */ jsx5("span", { children: "Include in push" }),
          /* @__PURE__ */ jsx5(
            Switch2,
            {
              "aria-label": "Include primary model in fleet push",
              checked: pack.scope.model,
              onCheckedChange: () => onTogglePlane("model")
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ jsx5("div", { className: "fmm-flat-group", children: /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "w-full", children: /* @__PURE__ */ jsx5(
        ListRow4,
        {
          action: /* @__PURE__ */ jsx5(
            ModelSlotPicker,
            {
              allowAuto: false,
              model: effectiveModel.default || "",
              onChange: handleModelChange,
              ownerConnectionId,
              profile,
              provider: effectiveModel.provider || "",
              reasoningEffort: effectiveModel.reasoning_effort || ""
            }
          ),
          description: pack.scope.model ? "This primary chat model will be pushed to selected destination agents." : "Off by default so specialist agents keep their own primary model. Changing this picker automatically opts it in.",
          title: "Main Chat Model"
        }
      ) }) }) })
    ] }),
    /* @__PURE__ */ jsxs5("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs5("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsx5(PanelSectionLabel, { children: "Primary Model Fallbacks" }),
          /* @__PURE__ */ jsxs5(Badge5, { size: "xs", variant: "muted", children: [
            effectiveFallbacks.length,
            " ",
            effectiveFallbacks.length === 1 ? "fallback" : "fallbacks"
          ] }),
          /* @__PURE__ */ jsx5(Badge5, { size: "xs", variant: pack.scope.fallback_providers ? "default" : "muted", children: pack.scope.fallback_providers ? "Included in push" : "Opt-in \xB7 Off" })
        ] }),
        /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-3", children: [
          /* @__PURE__ */ jsxs5("label", { className: "flex cursor-pointer items-center gap-2 text-xs text-muted-foreground", children: [
            /* @__PURE__ */ jsx5("span", { children: "Include in push" }),
            /* @__PURE__ */ jsx5(
              Switch2,
              {
                "aria-label": "Include primary model fallbacks in fleet push",
                checked: pack.scope.fallback_providers,
                onCheckedChange: () => onTogglePlane("fallback_providers")
              }
            )
          ] }),
          /* @__PURE__ */ jsxs5(Button5, { onClick: addFallback, size: "xs", type: "button", variant: "outline", children: [
            /* @__PURE__ */ jsx5(Codicon5, { name: "add", size: "0.75rem" }),
            /* @__PURE__ */ jsx5("span", { children: "Add Fallback" })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsx5("div", { className: "fmm-flat-group", children: effectiveFallbacks.length === 0 ? /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs5("div", { className: "text-xs text-muted-foreground", children: [
        "No primary model fallbacks configured. Click ",
        /* @__PURE__ */ jsx5("strong", { children: "Add Fallback" }),
        " to build an ordered failover chain when the main model fails or hits rate limits."
      ] }) }) : effectiveFallbacks.map((fb, idx) => /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs5("div", { className: "w-full space-y-2", children: [
        /* @__PURE__ */ jsxs5("div", { className: "flex flex-wrap items-center justify-between gap-2", children: [
          /* @__PURE__ */ jsxs5("div", { className: "flex min-w-0 items-center gap-2", children: [
            /* @__PURE__ */ jsxs5(Badge5, { size: "xs", variant: "outline", children: [
              "#",
              idx + 1
            ] }),
            /* @__PURE__ */ jsx5("span", { className: "text-xs font-medium text-muted-foreground", children: idx === 0 ? "First failover" : `Failover #${idx + 1}` })
          ] }),
          /* @__PURE__ */ jsxs5("div", { className: "flex flex-wrap items-center gap-1.5", children: [
            /* @__PURE__ */ jsx5(
              ModelSlotPicker,
              {
                allowAuto: false,
                model: fb.model || "",
                onChange: (next) => updateFallbackAt(idx, {
                  provider: next.provider,
                  model: next.model,
                  reasoning_effort: next.reasoning_effort ?? fb.reasoning_effort
                }),
                ownerConnectionId,
                profile,
                provider: fb.provider || "",
                reasoningEffort: fb.reasoning_effort || ""
              }
            ),
            /* @__PURE__ */ jsx5(
              Button5,
              {
                "aria-label": `Move fallback ${idx + 1} up`,
                disabled: idx === 0,
                onClick: () => moveFallback(idx, -1),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx5(Codicon5, { name: "arrow-up", size: "0.75rem" })
              }
            ),
            /* @__PURE__ */ jsx5(
              Button5,
              {
                "aria-label": `Move fallback ${idx + 1} down`,
                disabled: idx === effectiveFallbacks.length - 1,
                onClick: () => moveFallback(idx, 1),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx5(Codicon5, { name: "arrow-down", size: "0.75rem" })
              }
            ),
            /* @__PURE__ */ jsx5(
              Button5,
              {
                "aria-label": `Remove fallback ${idx + 1}`,
                onClick: () => removeFallback(idx),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx5(Codicon5, { name: "trash", size: "0.75rem" })
              }
            )
          ] })
        ] }),
        !simpleMode || fb.base_url ? /* @__PURE__ */ jsxs5("div", { className: "flex flex-wrap items-center gap-2 pl-8", children: [
          /* @__PURE__ */ jsx5("span", { className: "fmm-signal", children: "Base URL" }),
          /* @__PURE__ */ jsx5(
            Input4,
            {
              className: "fmm-mono h-7 flex-1 text-xs",
              onChange: (e) => updateFallbackAt(idx, { base_url: e.target.value }),
              placeholder: "Optional custom endpoint URL (leave blank for provider default)",
              value: fb.base_url || ""
            }
          )
        ] }) : null
      ] }) }, `fb-${idx}`)) })
    ] }),
    !simpleMode || pack.scope.providers ? /* @__PURE__ */ jsxs5("div", { className: "fmm-section", children: [
      /* @__PURE__ */ jsxs5("div", { className: "fmm-section-head", children: [
        /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsx5(PanelSectionLabel, { children: "Custom Provider Stubs" }),
          /* @__PURE__ */ jsx5(Badge5, { size: "xs", variant: "muted", children: providerEntries.length }),
          /* @__PURE__ */ jsx5(Badge5, { size: "xs", variant: pack.scope.providers ? "default" : "muted", children: pack.scope.providers ? "Included in push" : "Opt-in \xB7 Off" })
        ] }),
        /* @__PURE__ */ jsxs5("label", { className: "flex cursor-pointer items-center gap-2 text-xs text-muted-foreground", children: [
          /* @__PURE__ */ jsx5("span", { children: "Include in push" }),
          /* @__PURE__ */ jsx5(
            Switch2,
            {
              "aria-label": "Include custom provider stubs in fleet push",
              checked: pack.scope.providers,
              onCheckedChange: () => onTogglePlane("providers")
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ jsxs5("div", { className: "fmm-flat-group", children: [
        providerEntries.length === 0 ? /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "text-xs text-muted-foreground", children: "No custom provider endpoint stubs configured. Secrets and raw API keys are never stored or synced \u2014 only endpoint URLs, API mode, and env var names." }) }) : providerEntries.map(([slug, stub]) => /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs5("div", { className: "w-full space-y-2", children: [
          /* @__PURE__ */ jsxs5("div", { className: "flex items-center justify-between gap-2", children: [
            /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx5("span", { className: "fmm-mono text-xs font-medium", children: slug }),
              stub.key_env ? /* @__PURE__ */ jsxs5(Badge5, { size: "xs", variant: "outline", children: [
                "env: ",
                stub.key_env
              ] }) : null
            ] }),
            /* @__PURE__ */ jsx5(
              Button5,
              {
                "aria-label": `Remove provider stub ${slug}`,
                onClick: () => removeProviderStub(slug),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx5(Codicon5, { name: "trash", size: "0.75rem" })
              }
            )
          ] }),
          /* @__PURE__ */ jsxs5("div", { className: "grid grid-cols-1 gap-2 sm:grid-cols-3", children: [
            /* @__PURE__ */ jsx5(
              Input4,
              {
                className: "fmm-mono h-7 text-xs",
                onChange: (e) => updateProviderStub(slug, { base_url: e.target.value }),
                placeholder: "Base URL (e.g. https://.../v1)",
                value: stub.base_url || ""
              }
            ),
            /* @__PURE__ */ jsx5(
              Input4,
              {
                className: "fmm-mono h-7 text-xs",
                onChange: (e) => updateProviderStub(slug, { key_env: e.target.value }),
                placeholder: "API key env var (e.g. MY_API_KEY)",
                value: stub.key_env || ""
              }
            ),
            /* @__PURE__ */ jsxs5(
              Select4,
              {
                onValueChange: (v) => updateProviderStub(slug, {
                  api_mode: v === "__default__" ? "" : v
                }),
                value: stub.api_mode || "__default__",
                children: [
                  /* @__PURE__ */ jsx5(SelectTrigger4, { className: "h-7 text-xs", size: "sm", children: /* @__PURE__ */ jsx5(SelectValue4, { placeholder: "API mode" }) }),
                  /* @__PURE__ */ jsx5(SelectContent4, { children: API_MODE_OPTIONS.map((opt) => /* @__PURE__ */ jsx5(SelectItem4, { value: opt.value, children: opt.label }, opt.value)) })
                ]
              }
            )
          ] })
        ] }) }, slug)),
        /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs5("div", { className: "flex w-full items-center gap-2", children: [
          /* @__PURE__ */ jsx5(
            Input4,
            {
              className: "fmm-mono h-7 flex-1 text-xs",
              onChange: (e) => setNewProviderSlug(e.target.value),
              onKeyDown: (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addProviderStub();
                }
              },
              placeholder: "New provider slug (e.g. custom-vllm)",
              value: newProviderSlug
            }
          ),
          /* @__PURE__ */ jsxs5(
            Button5,
            {
              disabled: !newProviderSlug.trim(),
              onClick: addProviderStub,
              size: "xs",
              type: "button",
              variant: "outline",
              children: [
                /* @__PURE__ */ jsx5(Codicon5, { name: "add", size: "0.75rem" }),
                /* @__PURE__ */ jsx5("span", { children: "Add Provider" })
              ]
            }
          )
        ] }) })
      ] })
    ] }) : null
  ] });
}

// src-desktop/components/PushDrawer.tsx
import {
  AgentOrb,
  Badge as Badge6,
  Button as Button6,
  Checkbox,
  Codicon as Codicon6,
  ConnectionGlyph,
  Dialog as Dialog4,
  DialogContent as DialogContent4,
  DialogDescription as DialogDescription4,
  DialogFooter as DialogFooter4,
  DialogHeader as DialogHeader4,
  DialogTitle as DialogTitle4,
  Input as Input5,
  Loader,
  randomUuid as randomUuid2,
  ScrollArea,
  Select as Select5,
  SelectContent as SelectContent5,
  SelectItem as SelectItem5,
  SelectTrigger as SelectTrigger5,
  SelectValue as SelectValue5,
  StatusDot,
  ToggleRow as ToggleRow4,
  usePluginI18n
} from "@hermes/plugin-sdk";
import { useEffect, useMemo as useMemo3, useState as useState6 } from "react";
import { jsx as jsx6, jsxs as jsxs6 } from "react/jsx-runtime";
function defaultDecision(selected) {
  return {
    selected,
    skipPlanes: {},
    keepDefaultDelegation: false,
    providerRemap: {}
  };
}
function renderValue(value) {
  if (value === void 0 || value === null || value === "") return "Unset";
  if (typeof value !== "object") return String(value);
  return JSON.stringify(value, null, 2);
}
function ChangeList({ preview, fallback }) {
  if (!preview) return /* @__PURE__ */ jsx6("div", { className: "fmm-preview-note", children: "Comparing settings\u2026" });
  if (preview.error) return /* @__PURE__ */ jsx6("div", { role: "alert", className: "fmm-banner-danger", children: preview.error });
  if (!preview.changes.length) return /* @__PURE__ */ jsx6("div", { className: "fmm-preview-note", children: "No changes" });
  return /* @__PURE__ */ jsxs6("details", { className: "fmm-change-list", children: [
    /* @__PURE__ */ jsxs6("summary", { children: [
      preview.changes.length,
      " ",
      preview.changes.length === 1 ? "change" : "changes",
      fallback ? " \xB7 Estimated from CLI settings" : " \xB7 Compare settings"
    ] }),
    /* @__PURE__ */ jsxs6("div", { className: "fmm-comparison fmm-comparison-header", children: [
      /* @__PURE__ */ jsx6("span", { children: "Setting" }),
      /* @__PURE__ */ jsx6("span", { children: "Current" }),
      /* @__PURE__ */ jsx6("span", { children: "Proposed" })
    ] }),
    preview.changes.map((item, i) => /* @__PURE__ */ jsxs6("div", { className: "fmm-comparison", children: [
      /* @__PURE__ */ jsxs6("div", { children: [
        /* @__PURE__ */ jsx6("strong", { children: item.path }),
        /* @__PURE__ */ jsx6("small", { children: item.kind })
      ] }),
      /* @__PURE__ */ jsx6("pre", { "aria-label": "Current", children: renderValue(item.before) }),
      /* @__PURE__ */ jsx6("pre", { "aria-label": "Proposed", children: renderValue(item.after) })
    ] }, item.path + i))
  ] });
}
function PushDrawer({
  ctx,
  open,
  onOpenChange,
  pack,
  inspections,
  loadingFleet = false,
  sourceAgentKey,
  sourceMainModel,
  sourceFallbacks,
  sourcePlugins,
  simpleMode,
  onRefreshFleet,
  onInspectionsUpdated,
  onPushCompleted
}) {
  const t = usePluginI18n("fleet-model-matrix");
  const [decisions, setDecisions] = useState6({});
  const [autoEnablePlugins, setAutoEnablePlugins] = useState6(false);
  const [copyMainModel, setCopyMainModel] = useState6(false);
  const [copyFallbacks, setCopyFallbacks] = useState6(false);
  const [groups, setGroups] = useState6(() => loadTargetGroups(ctx));
  const [newGroupName, setNewGroupName] = useState6("");
  const [running, setRunning] = useState6(false);
  const [outcomes, setOutcomes] = useState6({});
  useEffect(() => {
    if (!open) return;
    setCopyMainModel(Boolean(pack.scope.model));
    setCopyFallbacks(Boolean(pack.scope.fallback_providers));
  }, [open, pack.scope.model, pack.scope.fallback_providers]);
  const effectivePushPack = useMemo3(() => {
    if (!simpleMode) return pack;
    const nextScope = {
      ...pack.scope,
      model: copyMainModel,
      fallback_providers: copyFallbacks
    };
    const next = {
      ...pack,
      scope: nextScope
    };
    if (copyMainModel) {
      next.model = pack.model ?? (sourceMainModel ? stripSecrets(sourceMainModel) : void 0);
    }
    if (copyFallbacks) {
      next.fallback_providers = pack.fallback_providers ?? (Array.isArray(sourceFallbacks) ? stripSecrets(sourceFallbacks) : []);
    }
    return next;
  }, [simpleMode, copyMainModel, copyFallbacks, pack, sourceMainModel, sourceFallbacks]);
  const effectiveAutoEnable = autoEnablePlugins;
  const requiredPlugins = useMemo3(
    () => detectRequiredPluginsForPack(effectivePushPack, effectivePushPack.scope, sourcePlugins),
    [effectivePushPack, sourcePlugins]
  );
  useEffect(() => {
    if (open) {
      setAutoEnablePlugins(false);
      setDecisions({});
      setOutcomes({});
    }
  }, [open]);
  useEffect(() => {
    if (!open || loadingFleet || running) return;
    setDecisions((prev) => {
      const keep = new Set(inspections.filter((i) => i.ok).map((i) => i.target.key));
      return Object.keys(prev).some((k) => !keep.has(k)) ? Object.fromEntries(Object.entries(prev).filter(([key]) => keep.has(key))) : prev;
    });
  }, [open, loadingFleet, running, inspections]);
  const groupedByMachine = useMemo3(() => {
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
  const profilesByMachine = useMemo3(() => {
    const map = /* @__PURE__ */ new Map();
    for (const grp of groupedByMachine) {
      map.set(
        grp.connectionId,
        grp.items.map((i) => i.target.targetProfile)
      );
    }
    return map;
  }, [groupedByMachine]);
  const preflightMap = useMemo3(() => {
    const map = /* @__PURE__ */ new Map();
    for (const insp of inspections) {
      const dec = decisions[insp.target.key] ?? defaultDecision(false);
      const machineProfiles = profilesByMachine.get(insp.target.connectionId) ?? [];
      map.set(
        insp.target.key,
        evaluateTargetPreflight(insp, effectivePushPack, machineProfiles, dec, {
          autoEnablePlugins: effectiveAutoEnable,
          sourcePlugins
        })
      );
    }
    return map;
  }, [decisions, inspections, effectivePushPack, profilesByMachine, effectiveAutoEnable, sourcePlugins]);
  const selection = useMemo3(
    () => inspections.filter((i) => i.ok && decisions[i.target.key]?.selected),
    [inspections, decisions]
  );
  const selectedCount = selection.length;
  const blocked = selection.some((i) => preflightMap.get(i.target.key)?.some((v) => v.severity === "error"));
  const request = useMemo3(
    () => ({ selection, pack: effectivePushPack, decisions }),
    [selection, effectivePushPack, decisions]
  );
  const [comparison, setComparison] = useState6();
  const previews = comparison?.request === request ? comparison.byKey : {};
  useEffect(() => {
    if (!open || !request.selection.length || loadingFleet || running || blocked) return;
    let cancelled = false;
    let cursor = 0;
    const compare = async () => {
      while (!cancelled && cursor < request.selection.length) {
        const inspection = request.selection[cursor++];
        const key = inspection.target.key;
        let preview;
        try {
          preview = { changes: await previewTargetChanges(inspection, request.pack, request.decisions[key]) };
        } catch (error) {
          preview = { changes: [], error: error instanceof Error ? error.message : "Could not compare settings." };
        }
        if (!cancelled) setComparison((prev) => ({
          request,
          byKey: { ...prev?.request === request ? prev.byKey : {}, [key]: preview }
        }));
      }
    };
    for (let i = 0; i < Math.min(3, request.selection.length); i++) void compare();
    return () => {
      cancelled = true;
    };
  }, [open, request, loadingFleet, running, blocked]);
  const ready = !loadingFleet && !blocked && selection.every((i) => {
    const preview = previews[i.target.key];
    return preview && !preview.error;
  });
  const changed = selection.filter((i) => previews[i.target.key]?.changes.length);
  const canApply = !running && ready && changed.length > 0;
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
  const selectPreset = (mode) => {
    setDecisions((prev) => {
      const next = { ...prev };
      for (const insp of inspections) {
        const selected = mode === "none" ? false : mode === "all" ? insp.ok : insp.ok && insp.target.key !== sourceAgentKey;
        next[insp.target.key] = { ...next[insp.target.key] ?? defaultDecision(false), selected };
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
    if (!canApply) return;
    const toApply = Object.fromEntries(changed.map((i) => [i.target.key, decisions[i.target.key]]));
    setRunning(true);
    setOutcomes({});
    try {
      const results = await pushPackToFleet(
        ctx,
        inspections,
        effectivePushPack,
        toApply,
        (outcome) => {
          setOutcomes((prev) => ({ ...prev, [outcome.targetKey]: outcome }));
        },
        { autoEnablePlugins: effectiveAutoEnable, sourcePlugins }
      );
      const pushedKeys = new Set(
        results.filter((r) => r.status === "verified").map((r) => r.targetKey)
      );
      if (pushedKeys.size > 0 && onInspectionsUpdated) {
        const pushedTargets = inspections.filter((i) => pushedKeys.has(i.target.key)).map((i) => i.target);
        const fresh = await Promise.all(
          pushedTargets.map((tgt) => inspectTarget(tgt, { foreground: true }))
        );
        onInspectionsUpdated(fresh);
      }
      setDecisions({});
      onPushCompleted();
    } finally {
      setRunning(false);
    }
  };
  const outcomeList = Object.values(outcomes);
  return /* @__PURE__ */ jsx6(Dialog4, { onOpenChange: (next) => {
    if (!running) onOpenChange(next);
  }, open, children: /* @__PURE__ */ jsxs6(DialogContent4, { className: "fmm-dialog-wide", children: [
    /* @__PURE__ */ jsxs6(DialogHeader4, { children: [
      /* @__PURE__ */ jsx6(DialogTitle4, { children: t("push.title") }),
      /* @__PURE__ */ jsxs6(DialogDescription4, { children: [
        pack.title,
        " \xB7 ",
        t("push.subtitle")
      ] })
    ] }),
    /* @__PURE__ */ jsxs6(ScrollArea, { className: "fmm-push-scroll", children: [
      requiredPlugins.length > 0 ? /* @__PURE__ */ jsx6("div", { className: "fmm-flat-group mb-4", children: /* @__PURE__ */ jsx6("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx6("div", { className: "w-full", children: /* @__PURE__ */ jsx6(
        ToggleRow4,
        {
          checked: autoEnablePlugins,
          description: `Allow Hermes to install or enable ${requiredPlugins.map((p) => p.name).join(", ")} on selected agents. Restoring model settings will leave plugins installed.`,
          disabled: running,
          label: "Install and enable required plugins for this push",
          onChange: setAutoEnablePlugins
        }
      ) }) }) }) : null,
      simpleMode && (sourceMainModel || pack.model || sourceFallbacks && sourceFallbacks.length > 0 || pack.fallback_providers && pack.fallback_providers.length > 0 || pack.scope.fallback_providers) ? /* @__PURE__ */ jsxs6("div", { className: "fmm-flat-group mb-4", children: [
        sourceMainModel || pack.model ? /* @__PURE__ */ jsx6("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx6("div", { className: "w-full", children: /* @__PURE__ */ jsx6(
          ToggleRow4,
          {
            checked: copyMainModel,
            description: "Keep off if each destination agent should keep its own primary chat model.",
            disabled: running,
            label: "Also copy Primary Agent Model",
            onChange: setCopyMainModel
          }
        ) }) }) : null,
        sourceFallbacks && sourceFallbacks.length > 0 || pack.fallback_providers && pack.fallback_providers.length > 0 || pack.scope.fallback_providers ? /* @__PURE__ */ jsx6("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx6("div", { className: "w-full", children: /* @__PURE__ */ jsx6(
          ToggleRow4,
          {
            checked: copyFallbacks,
            description: `Keep off if each destination agent should keep its own failover list (${(pack.fallback_providers ?? sourceFallbacks ?? []).length} configured).`,
            disabled: running,
            label: "Also copy Primary Model Fallbacks",
            onChange: setCopyFallbacks
          }
        ) }) }) : null
      ] }) : null,
      /* @__PURE__ */ jsxs6("div", { className: "fmm-toolbar-strip", children: [
        /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-center gap-1.5", children: [
          sourceAgentKey ? /* @__PURE__ */ jsx6(Button6, { disabled: running, onClick: () => selectPreset("others"), size: "xs", type: "button", variant: "outline", children: "All other agents" }) : null,
          /* @__PURE__ */ jsx6(Button6, { disabled: running, onClick: () => selectPreset("all"), size: "xs", type: "button", variant: "outline", children: "All agents" }),
          /* @__PURE__ */ jsx6(Button6, { disabled: running, onClick: () => selectPreset("none"), size: "xs", type: "button", variant: "ghost", children: "Clear" }),
          groups.length > 0 ? /* @__PURE__ */ jsxs6(Select5, { disabled: running, onValueChange: applyGroup, children: [
            /* @__PURE__ */ jsx6(SelectTrigger5, { className: "w-44", size: "sm", children: /* @__PURE__ */ jsx6(SelectValue5, { placeholder: "Saved group\u2026" }) }),
            /* @__PURE__ */ jsx6(SelectContent5, { children: groups.map((g) => /* @__PURE__ */ jsxs6(SelectItem5, { value: g.id, children: [
              g.name,
              " (",
              g.targetKeys.length,
              ")"
            ] }, g.id)) })
          ] }) : null
        ] }),
        !simpleMode ? /* @__PURE__ */ jsxs6("div", { className: "flex items-center gap-1.5", children: [
          /* @__PURE__ */ jsx6(
            Input5,
            {
              className: "h-7 w-36 text-xs",
              onChange: (e) => setNewGroupName(e.target.value),
              placeholder: "Save selection\u2026",
              value: newGroupName
            }
          ),
          /* @__PURE__ */ jsx6(Button6, { disabled: !newGroupName.trim() || selectedCount === 0, onClick: saveGroup, size: "xs", type: "button", variant: "outline", children: t("push.saveGroupBtn") })
        ] }) : null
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
            /* @__PURE__ */ jsx6("span", { children: "Refresh agents" })
          ] })
        ] }),
        loadingFleet && inspections.length === 0 ? /* @__PURE__ */ jsx6("div", { className: "py-6", children: /* @__PURE__ */ jsx6(Loader, { label: "Scanning destination agents\u2026" }) }) : null,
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
                /* @__PURE__ */ jsx6(ConnectionGlyph, { connection: { kind: machine.kind } }),
                /* @__PURE__ */ jsx6("span", { className: "text-sm font-medium", children: machine.label })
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
              const outcome = outcomes[tInfo.key];
              const isSource = tInfo.key === sourceAgentKey;
              return /* @__PURE__ */ jsx6("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs6("div", { className: "w-full", children: [
                /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [
                  /* @__PURE__ */ jsxs6("div", { className: "flex min-w-0 items-center gap-2.5", children: [
                    /* @__PURE__ */ jsx6(
                      Checkbox,
                      {
                        "aria-label": `Select ${tInfo.handle}`,
                        checked: dec.selected,
                        disabled: running || !insp.ok,
                        onCheckedChange: (v) => toggleTarget(tInfo.key, v === true)
                      }
                    ),
                    /* @__PURE__ */ jsx6(AgentOrb, { connectionId: tInfo.connectionId, profile: tInfo.targetProfile, size: 22 }),
                    /* @__PURE__ */ jsxs6("div", { className: "min-w-0", children: [
                      /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-center gap-2", children: [
                        /* @__PURE__ */ jsx6("span", { className: "text-sm font-medium", children: tInfo.displayName || tInfo.targetProfile }),
                        /* @__PURE__ */ jsx6("span", { className: "fmm-mono text-xs text-muted-foreground", children: tInfo.handle }),
                        isSource ? /* @__PURE__ */ jsx6(Badge6, { size: "xs", variant: "muted", children: "Loaded source" }) : null
                      ] }),
                      insp.ok ? tInfo.primaryModel ? /* @__PURE__ */ jsx6("div", { className: "fmm-mono fmm-meta-micro", children: tInfo.primaryModel }) : null : /* @__PURE__ */ jsx6("div", { className: "text-xs text-destructive", children: insp.error })
                    ] })
                  ] }),
                  /* @__PURE__ */ jsx6("div", { className: "flex items-center gap-2", children: outcome ? /* @__PURE__ */ jsxs6(
                    Badge6,
                    {
                      variant: outcome.status === "verified" ? "success" : outcome.status === "conflict" ? "warn" : outcome.status === "error" ? "destructive" : "muted",
                      children: [
                        /* @__PURE__ */ jsx6(
                          StatusDot,
                          {
                            tone: outcome.status === "verified" ? "good" : outcome.status === "conflict" ? "warn" : outcome.status === "error" ? "bad" : "muted"
                          }
                        ),
                        /* @__PURE__ */ jsx6("span", { children: outcome.status === "verified" ? "Synced" : outcome.status === "running" ? "Syncing\u2026" : outcome.status })
                      ]
                    }
                  ) : null })
                ] }),
                dec.selected && issues.length > 0 ? /* @__PURE__ */ jsx6("div", { className: "mt-2 space-y-1.5 pl-7", children: issues.map((issue, idx) => /* @__PURE__ */ jsxs6(
                  "div",
                  {
                    className: issue.severity === "error" ? "fmm-banner-danger" : "fmm-banner-warn",
                    children: [
                      /* @__PURE__ */ jsx6("span", { className: "min-w-0 flex-1", children: issue.message }),
                      /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-center gap-1.5", children: [
                        issue.canKeepDefaultDelegation ? /* @__PURE__ */ jsx6(
                          Button6,
                          {
                            disabled: running,
                            size: "xs",
                            type: "button",
                            variant: "outline",
                            onClick: () => setDecisions((prev) => ({
                              ...prev,
                              [tInfo.key]: { ...dec, keepDefaultDelegation: true }
                            })),
                            children: "Use default delegation"
                          }
                        ) : null,
                        issue.canSkipPlane ? /* @__PURE__ */ jsxs6(
                          Button6,
                          {
                            disabled: running,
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
                          Select5,
                          {
                            disabled: running,
                            onValueChange: (newProv) => setDecisions((prev) => ({
                              ...prev,
                              [tInfo.key]: {
                                ...dec,
                                providerRemap: { ...dec.providerRemap, [issue.provider]: newProv }
                              }
                            })),
                            value: dec.providerRemap[issue.provider] ?? "",
                            children: [
                              /* @__PURE__ */ jsx6(SelectTrigger5, { className: "w-48", size: "sm", children: /* @__PURE__ */ jsx6(SelectValue5, { placeholder: "Remap provider\u2026" }) }),
                              /* @__PURE__ */ jsx6(SelectContent5, { children: insp.authenticatedProviders.map((ap) => /* @__PURE__ */ jsxs6(SelectItem5, { value: ap, children: [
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
                dec.selected && !blocked ? /* @__PURE__ */ jsx6(ChangeList, { preview: previews[tInfo.key], fallback: insp.tier === "B" }) : null,
                dec.selected && (dec.keepDefaultDelegation || Object.keys(dec.skipPlanes).length || Object.keys(dec.providerRemap).length) ? /* @__PURE__ */ jsx6(
                  Button6,
                  {
                    disabled: running,
                    size: "xs",
                    variant: "ghost",
                    type: "button",
                    onClick: () => setDecisions((prev) => ({ ...prev, [tInfo.key]: defaultDecision(true) })),
                    children: "Reset overrides"
                  }
                ) : null,
                outcome?.message && outcome.status !== "skipped" ? /* @__PURE__ */ jsx6("div", { className: "mt-1.5 pl-7 text-xs text-muted-foreground", children: outcome.message }) : null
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
      /* @__PURE__ */ jsx6("span", { className: "fmm-push-summary", role: "status", children: running ? "Applying settings\u2026" : blocked ? "Resolve errors before applying." : !selectedCount ? "Select at least one destination." : !ready ? "Check the preview for each selected agent." : !changed.length ? "All selected agents match." : selectedCount === 1 ? "1 agent will be updated." : `${changed.length} of ${selectedCount} agents will be updated.` }),
      /* @__PURE__ */ jsx6(Button6, { disabled: running, onClick: () => onOpenChange(false), type: "button", variant: "outline", children: "Close" }),
      /* @__PURE__ */ jsxs6(Button6, { disabled: !canApply, onClick: executePush, type: "button", children: [
        /* @__PURE__ */ jsx6(Codicon6, { name: running ? "loading" : "cloud-upload", size: "0.85rem", spinning: running }),
        /* @__PURE__ */ jsx6("span", { children: running ? t("push.pushing") : changed.length ? `Apply to ${changed.length} agent${changed.length === 1 ? "" : "s"}` : t("push.runPush") })
      ] })
    ] })
  ] }) });
}

// src-desktop/components/MatrixWorkspace.tsx
import { Fragment as Fragment3, jsx as jsx7, jsxs as jsxs7 } from "react/jsx-runtime";
var UI_MODE_STORAGE_KEY = "ui_mode";
var EXACT_SYNC_MERGE = {
  auxiliary: "replace",
  delegation: "replace",
  moa: "replace",
  model: "patch",
  fallback_providers: "replace",
  providers: "patch"
};
function slugifyProfileName(title) {
  const clean = title.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return clean && /^[a-z0-9]/.test(clean) ? clean : "routing-profile";
}
function pruneDisabledPluginAuxSlots(pack, plugins) {
  const disabledPrefixes = plugins.filter((p) => p.status === "disabled" && typeof p.name === "string" && p.name.length > 0).map((p) => p.name.toLowerCase().replace(/-/g, "_"));
  if (disabledPrefixes.length === 0) return pack;
  const customSlots = getAuxPluginSlots(pack.auxiliary);
  const toDrop = customSlots.filter((slotKey) => {
    const lk = slotKey.toLowerCase();
    return disabledPrefixes.some((pref) => lk === pref || lk.startsWith(`${pref}_`));
  });
  if (toDrop.length === 0) return pack;
  const next = deepClone(pack);
  for (const k of toDrop) {
    delete next.auxiliary[k];
  }
  return next;
}
function MatrixWorkspace({ ctx, pushDrawerAtom }) {
  const t = usePluginI18n2("fleet-model-matrix");
  const qc = useQueryClient();
  const activeProfile = useValue(host2.state.profile);
  const activeConnId = useValue(host2.state.connectionId);
  const pushOpen = useValue(pushDrawerAtom);
  const [uiMode, setUiModeState] = useState7(
    () => ctx.storage.get(UI_MODE_STORAGE_KEY, "simple") === "advanced" ? "advanced" : "simple"
  );
  const setUiMode = useCallback2(
    (next) => {
      setUiModeState(next);
      ctx.storage.set(UI_MODE_STORAGE_KEY, next);
    },
    [ctx]
  );
  const [railMode, setRailMode] = useState7("packs");
  const [searchText, setSearchText] = useState7("");
  const [activeTab, setActiveTab] = useState7("auxiliary");
  const [pack, setPack] = useState7(
    () => createBlankPack("live-routing", "Loading Agent\u2026")
  );
  const [hasSource, setHasSource] = useState7(false);
  const [dirty, setDirty] = useState7(false);
  const [selectedAgentKey, setSelectedAgentKey] = useState7("");
  const [loadingAgent, setLoadingAgent] = useState7(false);
  const [sourcePlugins, setSourcePlugins] = useState7([]);
  const [liveSourceInspection, setLiveSourceInspection] = useState7(null);
  const initialHydratedRef = useRef2(false);
  const loadSeqRef = useRef2(0);
  const dirtyRef = useRef2(false);
  dirtyRef.current = dirty;
  const [saveOpen, setSaveOpen] = useState7(false);
  const [saveTitle, setSaveTitle] = useState7("");
  const [saveDesc, setSaveDesc] = useState7("");
  const [importOpen, setImportOpen] = useState7(false);
  const [importText, setImportText] = useState7("");
  const [importError, setImportError] = useState7(null);
  const [exportPack, setExportPack] = useState7(null);
  const [exportFormat, setExportFormat] = useState7("yaml");
  const [renameTarget, setRenameTarget] = useState7(null);
  const [renameTitle, setRenameTitle] = useState7("");
  const [renameError, setRenameError] = useState7(null);
  const [renaming, setRenaming] = useState7(false);
  const [deleteTargetName, setDeleteTargetName] = useState7(null);
  const [restoreTarget, setRestoreTarget] = useState7(null);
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
      return {
        targets,
        inspections: inspections2,
        unreachableSources: targetsQuery.data?.unreachableSources ?? []
      };
    },
    enabled: pushOpen && targets.length > 0,
    staleTime: 2e4
  });
  const inspections = fleetQuery.data?.inspections ?? [];
  const preferredTarget = useMemo4(
    () => findPreferredTarget(targets, activeConnId, activeProfile),
    [targets, activeConnId, activeProfile]
  );
  const snapshotsQuery = useQuery({
    queryKey: ["fmm-snapshots", targetKeysSig],
    queryFn: () => listAllSnapshots(ctx, targets),
    enabled: uiMode === "advanced" && railMode === "history" && targets.length > 0
  });
  const upsertInspections = useCallback2(
    (freshList) => {
      if (freshList.length === 0) return;
      const byKey = new Map(freshList.map((i) => [i.target.key, i]));
      const current = qc.getQueryData(["fmm-fleet-targets", targetKeysSig]);
      if (!current) return;
      const updated = current.inspections.map((existing) => byKey.get(existing.target.key) ?? existing);
      qc.setQueryData(["fmm-fleet-targets", targetKeysSig], {
        ...current,
        inspections: updated
      });
    },
    [qc, targetKeysSig]
  );
  const loadAgentIntoDisplay = useCallback2(
    async (target, notify = false) => {
      const seq = ++loadSeqRef.current;
      setLoadingAgent(true);
      try {
        const insp = await inspectTarget(target, { foreground: true, quick: true });
        if (seq !== loadSeqRef.current) return;
        if (!insp.ok) {
          host2.notifyError(insp.error || `Could not read settings from ${target.handle}`, "Load Failed");
          return;
        }
        setSelectedAgentKey(target.key);
        setHasSource(true);
        setSourcePlugins([]);
        setLiveSourceInspection(insp);
        upsertInspections([insp]);
        const title = target.displayName || target.targetProfile;
        const captured = capturePackFromConfig(insp.rawConfig, {
          name: slugifyProfileName(title),
          title,
          source_hint: target.handle,
          merge_mode: EXACT_SYNC_MERGE
        });
        setPack(captured);
        setDirty(false);
        if (notify) {
          host2.notify({
            kind: "success",
            title: "Agent loaded",
            message: `Loaded live model routing from ${title} (${target.handle})`
          });
        }
        void fetchAgentPluginInventory(target.route).then((plugins) => {
          if (seq !== loadSeqRef.current) return;
          setSourcePlugins(plugins);
          if (!dirtyRef.current && plugins.length > 0) {
            setPack((prev) => pruneDisabledPluginAuxSlots(prev, plugins));
          }
        }).catch(() => {
        });
      } catch (err) {
        if (seq === loadSeqRef.current) {
          host2.notifyError(err, "Could not load agent settings");
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setLoadingAgent(false);
        }
      }
    },
    [upsertInspections]
  );
  useEffect2(() => {
    if (initialHydratedRef.current || !preferredTarget) return;
    initialHydratedRef.current = true;
    void loadAgentIntoDisplay(preferredTarget, false);
  }, [preferredTarget, loadAgentIntoDisplay]);
  const selectSavedProfile = async (summary) => {
    const seq = ++loadSeqRef.current;
    initialHydratedRef.current = true;
    setLoadingAgent(false);
    const loaded = await loadStoredPack(ctx, summary.name);
    if (loaded && seq === loadSeqRef.current) {
      setHasSource(true);
      setSourcePlugins([]);
      setLiveSourceInspection(null);
      setPack({ ...loaded, merge_mode: { ...EXACT_SYNC_MERGE, ...loaded.merge_mode } });
      setDirty(false);
      setSelectedAgentKey("");
      setStoredActivePackName(ctx, loaded.name);
    }
  };
  const updatePack = (updater) => {
    setPack((prev) => updater(prev));
    setDirty(true);
  };
  const openSaveDialog = () => {
    setSaveTitle(pack.title || "My routing preset");
    setSaveDesc(pack.description || "");
    setSaveOpen(true);
  };
  const handleConfirmSaveProfile = async () => {
    const cleanTitle = saveTitle.trim() || "My routing preset";
    const slug = slugifyProfileName(cleanTitle);
    try {
      const toSave = {
        ...pack,
        name: slug,
        title: cleanTitle,
        description: saveDesc.trim() || pack.description
      };
      const saved = await saveStoredPack(ctx, toSave);
      setPack(saved);
      setDirty(false);
      setStoredActivePackName(ctx, saved.name);
      setSaveOpen(false);
      await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
      host2.notify({ kind: "success", title: "Preset saved", message: `Saved "${saved.title}"` });
    } catch (err) {
      host2.notifyError(err, "Could not save preset");
    }
  };
  const openRenameDialog = (summary) => {
    setRenameTarget(summary);
    setRenameTitle(summary.title);
    setRenameError(null);
  };
  const handleConfirmRenameProfile = async () => {
    if (!renameTarget) return;
    const cleanTitle = renameTitle.trim();
    if (!cleanTitle) {
      setRenameError("Enter a preset name.");
      return;
    }
    const nextSlug = slugifyProfileName(cleanTitle);
    const existingList = packsQuery.data ?? [];
    if (nextSlug !== renameTarget.name && existingList.some((p) => p.name === nextSlug)) {
      setRenameError(`A saved preset named "${cleanTitle}" already exists.`);
      return;
    }
    setRenaming(true);
    setRenameError(null);
    try {
      const loaded = await loadStoredPack(ctx, renameTarget.name);
      if (!loaded) {
        setRenameError("Could not load saved preset to rename.");
        return;
      }
      const renamed = await saveStoredPack(ctx, {
        ...loaded,
        name: nextSlug,
        title: cleanTitle
      });
      if (nextSlug !== renameTarget.name) {
        await deleteStoredPack(ctx, renameTarget.name);
      }
      if (!selectedAgentKey && pack.name === renameTarget.name) {
        setPack((prev) => ({ ...prev, name: renamed.name, title: renamed.title }));
        setStoredActivePackName(ctx, renamed.name);
      }
      await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
      host2.notify({
        kind: "success",
        title: "Preset renamed",
        message: `Renamed "${renameTarget.title}" to "${renamed.title}"`
      });
      setRenameTarget(null);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : String(err));
    } finally {
      setRenaming(false);
    }
  };
  const handleImport = async () => {
    try {
      setImportError(null);
      const parsed = parsePackText(importText);
      const saved = await saveStoredPack(ctx, parsed);
      ++loadSeqRef.current;
      initialHydratedRef.current = true;
      setLoadingAgent(false);
      setHasSource(true);
      setSourcePlugins([]);
      setLiveSourceInspection(null);
      setPack(saved);
      setDirty(false);
      setSelectedAgentKey("");
      setStoredActivePackName(ctx, saved.name);
      setImportOpen(false);
      setImportText("");
      await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
      host2.notify({ kind: "success", title: "Preset imported", message: `Imported "${saved.title}"` });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };
  const validationIssues = useMemo4(() => validatePack(pack), [pack]);
  const errorIssues = validationIssues.filter((i) => i.severity === "error");
  const filteredPacks = useMemo4(() => {
    const q = searchText.trim().toLowerCase();
    const list = packsQuery.data ?? [];
    if (!q) return list;
    return list.filter(
      (p) => p.name.toLowerCase().includes(q) || p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    );
  }, [packsQuery.data, searchText]);
  const filteredSnapshots = useMemo4(() => {
    const q = searchText.trim().toLowerCase();
    const list = snapshotsQuery.data ?? [];
    if (!q) return list;
    return list.filter(
      (s) => s.label.toLowerCase().includes(q) || s.snapshot_id.toLowerCase().includes(q) || (s.handle || s.profile).toLowerCase().includes(q)
    );
  }, [snapshotsQuery.data, searchText]);
  const toggleScope = (plane, jumpToPrimaryOnEnable = false) => {
    const sourceInsp = (selectedAgentKey ? inspections.find((i) => i.ok && i.target.key === selectedAgentKey) : void 0) ?? liveSourceInspection ?? (preferredTarget ? inspections.find((i) => i.ok && i.target.key === preferredTarget.key) : void 0);
    const enabling = !pack.scope[plane];
    updatePack((prev) => {
      const next = {
        ...prev,
        scope: { ...prev.scope, [plane]: enabling }
      };
      if (enabling) {
        const raw = sourceInsp?.ok ? sourceInsp.rawConfig : {};
        if (plane === "model" && !next.model) {
          next.model = isPlainObject(raw.model) ? stripSecrets(raw.model) : { provider: "", default: "", reasoning_effort: "" };
        }
        if (plane === "fallback_providers" && !next.fallback_providers) {
          next.fallback_providers = Array.isArray(raw.fallback_providers) ? stripSecrets(raw.fallback_providers) : [];
        }
        if (plane === "providers" && !next.providers) {
          next.providers = isPlainObject(raw.providers) ? sanitizeProviderStubs(raw.providers) : {};
        }
      }
      return next;
    });
    if (jumpToPrimaryOnEnable && enabling && (plane === "model" || plane === "fallback_providers" || plane === "providers")) {
      setActiveTab("primary");
    }
  };
  const availableProfilesOnActive = useMemo4(
    () => targets.filter((tgt) => tgt.connectionId === (activeConnId || "local")).map((tgt) => tgt.targetProfile),
    [activeConnId, targets]
  );
  const reachableTargets = useMemo4(() => targets.filter((tgt) => tgt.reachable), [targets]);
  const selectedTargetObj = useMemo4(
    () => targets.find((tgt) => tgt.key === selectedAgentKey) ?? null,
    [targets, selectedAgentKey]
  );
  const activeSourceInspection = useMemo4(() => {
    return selectedAgentKey ? inspections.find((i) => i.ok && i.target.key === selectedAgentKey) ?? (liveSourceInspection?.ok && liveSourceInspection.target.key === selectedAgentKey ? liveSourceInspection : void 0) : liveSourceInspection;
  }, [selectedAgentKey, inspections, liveSourceInspection]);
  const sourceMainModel = useMemo4(() => {
    const rawModel = activeSourceInspection?.rawConfig?.model;
    return isPlainObject(rawModel) ? rawModel : void 0;
  }, [activeSourceInspection]);
  const sourceFallbacks = useMemo4(() => {
    const rawFb = activeSourceInspection?.rawConfig?.fallback_providers;
    return Array.isArray(rawFb) ? stripSecrets(rawFb) : void 0;
  }, [activeSourceInspection]);
  const sourceProviders = useMemo4(() => {
    const rawProv = activeSourceInspection?.rawConfig?.providers;
    return isPlainObject(rawProv) ? sanitizeProviderStubs(rawProv) : void 0;
  }, [activeSourceInspection]);
  return /* @__PURE__ */ jsxs7("div", { className: "fmm-root", children: [
    /* @__PURE__ */ jsx7(
      PanelHeader,
      {
        actions: /* @__PURE__ */ jsxs7("div", { className: "fmm-header-controls", children: [
          /* @__PURE__ */ jsx7(
            SegmentedControl4,
            {
              onChange: setUiMode,
              options: [
                { id: "simple", label: "Simple" },
                { id: "advanced", label: "Advanced" }
              ],
              sizing: "content",
              value: uiMode
            }
          ),
          /* @__PURE__ */ jsxs7(Button7, { disabled: !hasSource || loadingAgent, onClick: openSaveDialog, size: "sm", type: "button", variant: dirty ? "secondary" : "outline", children: [
            /* @__PURE__ */ jsx7(Codicon7, { name: "save", size: "0.85rem" }),
            /* @__PURE__ */ jsx7("span", { children: t("workspace.savePack") })
          ] }),
          /* @__PURE__ */ jsxs7(
            Button7,
            {
              disabled: !hasSource || errorIssues.length > 0 || loadingAgent,
              onClick: () => pushDrawerAtom.set(true),
              size: "sm",
              type: "button",
              variant: "default",
              children: [
                /* @__PURE__ */ jsx7(Codicon7, { name: "cloud-upload", size: "0.85rem" }),
                /* @__PURE__ */ jsx7("span", { children: t("workspace.pushCta") })
              ]
            }
          )
        ] }),
        meta: dirty ? /* @__PURE__ */ jsx7(Badge7, { size: "xs", variant: "warn", children: t("workspace.unsavedChanges") }) : loadingAgent ? /* @__PURE__ */ jsx7(Badge7, { size: "xs", variant: "muted", children: "Loading\u2026" }) : hasSource ? /* @__PURE__ */ jsx7(Badge7, { size: "xs", variant: "muted", children: selectedAgentKey ? "From agent" : "Saved preset" }) : null,
        subtitle: pack.source_hint ? `Loaded from ${pack.source_hint}` : t("plugin.subtitle"),
        title: hasSource ? pack.title : t("plugin.title")
      }
    ),
    /* @__PURE__ */ jsxs7("div", { className: "fmm-scope-bar", children: [
      /* @__PURE__ */ jsxs7("div", { className: "flex flex-wrap items-center gap-2", children: [
        /* @__PURE__ */ jsx7("span", { className: "fmm-signal", children: "Agent" }),
        /* @__PURE__ */ jsxs7(
          Select6,
          {
            disabled: loadingAgent || reachableTargets.length === 0,
            onValueChange: (key) => {
              const tgt = targets.find((x) => x.key === key);
              if (tgt) void loadAgentIntoDisplay(tgt, true);
            },
            value: selectedAgentKey,
            children: [
              /* @__PURE__ */ jsx7(SelectTrigger6, { className: "w-60", size: "sm", children: /* @__PURE__ */ jsx7(SelectValue6, { placeholder: "Choose an agent to load\u2026" }) }),
              /* @__PURE__ */ jsx7(SelectContent6, { children: reachableTargets.map((tgt) => /* @__PURE__ */ jsxs7(SelectItem6, { value: tgt.key, children: [
                tgt.displayName || tgt.targetProfile,
                " (",
                tgt.handle,
                ")",
                tgt.connectionKind !== "local" ? ` \xB7 ${tgt.connectionLabel}` : ""
              ] }, tgt.key)) })
            ]
          }
        ),
        /* @__PURE__ */ jsxs7(
          Button7,
          {
            disabled: loadingAgent || !selectedTargetObj,
            onClick: () => selectedTargetObj && void loadAgentIntoDisplay(selectedTargetObj, true),
            size: "xs",
            type: "button",
            variant: "ghost",
            children: [
              /* @__PURE__ */ jsx7(Codicon7, { name: loadingAgent ? "loading" : "refresh", size: "0.8rem", spinning: loadingAgent }),
              /* @__PURE__ */ jsx7("span", { children: "Reload" })
            ]
          }
        )
      ] }),
      uiMode === "simple" ? (packsQuery.data?.length ?? 0) > 0 ? /* @__PURE__ */ jsxs7("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx7("span", { className: "fmm-signal", children: "Saved preset" }),
        /* @__PURE__ */ jsxs7(
          Select6,
          {
            onValueChange: (name) => {
              const summary = (packsQuery.data ?? []).find((p) => p.name === name);
              if (summary) void selectSavedProfile(summary);
            },
            value: !selectedAgentKey ? pack.name : "",
            children: [
              /* @__PURE__ */ jsx7(SelectTrigger6, { className: "w-52", size: "sm", children: /* @__PURE__ */ jsx7(SelectValue6, { placeholder: "Load saved preset\u2026" }) }),
              /* @__PURE__ */ jsx7(SelectContent6, { children: (packsQuery.data ?? []).map((summary) => /* @__PURE__ */ jsx7(SelectItem6, { value: summary.name, children: summary.title }, summary.name)) })
            ]
          }
        ),
        (() => {
          const activeSaved = !selectedAgentKey ? (packsQuery.data ?? []).find((p) => p.name === pack.name) : void 0;
          if (!activeSaved) return null;
          return /* @__PURE__ */ jsxs7("div", { className: "flex items-center gap-1", children: [
            /* @__PURE__ */ jsx7(
              Button7,
              {
                "aria-label": "Rename saved preset",
                onClick: () => openRenameDialog(activeSaved),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx7(Codicon7, { name: "edit", size: "0.8rem" })
              }
            ),
            /* @__PURE__ */ jsx7(
              Button7,
              {
                "aria-label": "Delete saved preset",
                onClick: () => setDeleteTargetName(activeSaved.name),
                size: "icon-xs",
                type: "button",
                variant: "ghost",
                children: /* @__PURE__ */ jsx7(Codicon7, { name: "trash", size: "0.8rem" })
              }
            )
          ] });
        })()
      ] }) : null : /* @__PURE__ */ jsxs7("div", { className: "fmm-scope-pills", children: [
        /* @__PURE__ */ jsx7("span", { className: "fmm-signal mr-1", children: t("workspace.scopeLabel") }),
        [
          ["auxiliary", "Auxiliary"],
          ["delegation", "Delegation"],
          ["moa", "MoA"]
        ].map(([key, label]) => /* @__PURE__ */ jsxs7(
          "button",
          {
            className: "fmm-scope-chip",
            "aria-pressed": Boolean(pack.scope[key]),
            "data-active": pack.scope[key] ? "true" : "false",
            onClick: () => toggleScope(key, true),
            type: "button",
            children: [
              /* @__PURE__ */ jsx7(Codicon7, { name: pack.scope[key] ? "check" : "circle-outline", size: "0.75rem" }),
              /* @__PURE__ */ jsx7("span", { children: label })
            ]
          },
          key
        )),
        /* @__PURE__ */ jsx7(Separator, { className: "mx-1 h-4", orientation: "vertical" }),
        [
          ["model", "Main Model"],
          ["fallback_providers", "Fallbacks"],
          ["providers", "Providers"]
        ].map(([key, label]) => /* @__PURE__ */ jsxs7(
          "button",
          {
            className: "fmm-scope-chip",
            "aria-pressed": Boolean(pack.scope[key]),
            "data-active": pack.scope[key] ? "true" : "false",
            "data-optin": "true",
            onClick: () => toggleScope(key, true),
            type: "button",
            children: [
              /* @__PURE__ */ jsx7(Codicon7, { name: pack.scope[key] ? "check" : "add", size: "0.75rem" }),
              /* @__PURE__ */ jsx7("span", { children: label })
            ]
          },
          key
        ))
      ] })
    ] }),
    uiMode === "advanced" && hasSource ? /* @__PURE__ */ jsxs7("div", { className: "fmm-sync-policy", children: [
      /* @__PURE__ */ jsx7("span", { className: "fmm-signal", children: "Routing mode" }),
      /* @__PURE__ */ jsxs7(
        Select6,
        {
          value: (/* @__PURE__ */ new Set([pack.merge_mode.auxiliary, pack.merge_mode.delegation, pack.merge_mode.moa])).size > 1 ? "mixed" : pack.merge_mode.auxiliary,
          onValueChange: (v) => {
            if (v !== "patch" && v !== "replace") return;
            updatePack((prev) => ({ ...prev, merge_mode: { ...prev.merge_mode, auxiliary: v, delegation: v, moa: v } }));
          },
          children: [
            /* @__PURE__ */ jsx7(SelectTrigger6, { size: "sm", className: "w-40", children: /* @__PURE__ */ jsx7(SelectValue6, {}) }),
            /* @__PURE__ */ jsxs7(SelectContent6, { children: [
              /* @__PURE__ */ jsx7(SelectItem6, { value: "patch", children: "Merge" }),
              /* @__PURE__ */ jsx7(SelectItem6, { value: "replace", children: "Replace" }),
              /* @__PURE__ */ jsx7(SelectItem6, { disabled: true, value: "mixed", children: "Mixed" })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ jsx7("span", { children: "Merge keeps extra routes and presets. Replace can remove them." })
    ] }) : null,
    errorIssues.length > 0 ? /* @__PURE__ */ jsx7("div", { className: "px-5 pt-3", children: /* @__PURE__ */ jsx7("div", { className: "fmm-banner-danger", children: /* @__PURE__ */ jsxs7("div", { children: [
      /* @__PURE__ */ jsxs7("strong", { children: [
        errorIssues.length,
        " error(s) to fix before pushing:"
      ] }),
      " ",
      errorIssues[0].message
    ] }) }) }) : null,
    /* @__PURE__ */ jsxs7(PanelBody, { className: "fmm-panel-body", children: [
      uiMode === "advanced" ? /* @__PURE__ */ jsxs7("div", { className: "fmm-rail-col", children: [
        /* @__PURE__ */ jsxs7("div", { className: "fmm-rail-actions", children: [
          /* @__PURE__ */ jsxs7("div", { className: "flex items-center gap-1.5", children: [
            /* @__PURE__ */ jsxs7(
              Button7,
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
                  /* @__PURE__ */ jsx7(Codicon7, { name: "cloud-download", size: "0.75rem" }),
                  /* @__PURE__ */ jsx7("span", { children: "Import" })
                ]
              }
            ),
            /* @__PURE__ */ jsxs7(
              Button7,
              {
                className: "flex-1",
                onClick: () => setExportPack(pack),
                size: "xs",
                type: "button",
                variant: "outline",
                children: [
                  /* @__PURE__ */ jsx7(Codicon7, { name: "export", size: "0.75rem" }),
                  /* @__PURE__ */ jsx7("span", { children: "Export" })
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsx7(
            SegmentedControl4,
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
        /* @__PURE__ */ jsx7(
          PanelList,
          {
            className: "fmm-panel-list",
            onSearchChange: setSearchText,
            searchPlaceholder: t("library.searchPlaceholder"),
            searchValue: searchText,
            children: railMode === "packs" ? filteredPacks.length === 0 ? /* @__PURE__ */ jsx7(
              PanelEmpty,
              {
                description: t("library.emptyPacksDesc"),
                icon: "layers",
                title: t("library.emptyPacks")
              }
            ) : filteredPacks.map((summary) => /* @__PURE__ */ jsx7("div", { className: "mb-1", children: /* @__PURE__ */ jsx7(
              PanelListRow,
              {
                active: !selectedAgentKey && pack.name === summary.name,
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
                    icon: "edit",
                    label: "Rename preset",
                    onSelect: () => openRenameDialog(summary)
                  },
                  {
                    icon: "trash",
                    label: "Delete preset",
                    tone: "danger",
                    onSelect: () => setDeleteTargetName(summary.name)
                  }
                ],
                meta: /* @__PURE__ */ jsxs7("span", { className: "flex items-center gap-1", children: [
                  summary.scope.auxiliary ? /* @__PURE__ */ jsxs7(PanelPill, { tone: "muted", children: [
                    "AUX ",
                    summary.aux_configured_count
                  ] }) : null,
                  summary.scope.delegation ? /* @__PURE__ */ jsxs7(PanelPill, { tone: "muted", children: [
                    "R ",
                    summary.routes_count
                  ] }) : null,
                  summary.scope.moa ? /* @__PURE__ */ jsxs7(PanelPill, { tone: "muted", children: [
                    "MOA ",
                    summary.moa_presets_count
                  ] }) : null
                ] }),
                onSelect: () => void selectSavedProfile(summary),
                rowKey: summary.name,
                title: summary.title
              }
            ) }, summary.name)) : filteredSnapshots.length === 0 ? /* @__PURE__ */ jsx7(
              PanelEmpty,
              {
                description: t("library.emptySnapshotsDesc"),
                icon: "history",
                title: t("library.emptySnapshots")
              }
            ) : filteredSnapshots.map((snap) => /* @__PURE__ */ jsx7(
              PanelListRow,
              {
                active: false,
                icon: "history",
                meta: "Restore",
                onSelect: () => setRestoreTarget(snap),
                rowKey: JSON.stringify([snap.connection_id, snap.profile, snap.snapshot_id]),
                title: `${snap.handle || snap.profile} \xB7 ${snap.pack_name}`
              },
              JSON.stringify([snap.connection_id, snap.profile, snap.snapshot_id])
            ))
          }
        )
      ] }) : null,
      /* @__PURE__ */ jsx7(PanelDetail, { children: !hasSource ? /* @__PURE__ */ jsx7("div", { className: "fmm-banner-info", role: "status", children: loadingAgent || targetsQuery.isFetching ? "Reading agent settings\u2026" : "Choose a connected agent or a saved preset to start. Use Advanced to import a preset." }) : /* @__PURE__ */ jsxs7(Fragment3, { children: [
        /* @__PURE__ */ jsx7("div", { className: "fmm-tabs-bar", children: /* @__PURE__ */ jsx7(Tabs, { onValueChange: (v) => setActiveTab(v), value: activeTab, children: /* @__PURE__ */ jsxs7(TabsList, { children: [
          /* @__PURE__ */ jsx7(TabsTrigger, { value: "primary", children: t("workspace.tabPrimary") }),
          /* @__PURE__ */ jsx7(TabsTrigger, { value: "auxiliary", children: t("workspace.tabAuxiliary") }),
          /* @__PURE__ */ jsx7(TabsTrigger, { value: "delegation", children: t("workspace.tabDelegation") }),
          /* @__PURE__ */ jsx7(TabsTrigger, { value: "moa", children: t("workspace.tabMoa") })
        ] }) }) }),
        /* @__PURE__ */ jsxs7("div", { className: "pt-2", children: [
          activeTab === "primary" ? /* @__PURE__ */ jsx7(
            PrimaryModelEditor,
            {
              onTogglePlane: (plane) => toggleScope(plane, false),
              onUpdateFallbacks: (nextFallbacks) => updatePack((prev) => ({
                ...prev,
                scope: { ...prev.scope, fallback_providers: true },
                fallback_providers: nextFallbacks
              })),
              onUpdateModel: (nextModel) => updatePack((prev) => ({
                ...prev,
                scope: { ...prev.scope, model: true },
                model: nextModel
              })),
              onUpdateProviders: (nextProviders) => updatePack((prev) => ({
                ...prev,
                scope: { ...prev.scope, providers: true },
                providers: nextProviders
              })),
              ownerConnectionId: activeConnId ?? void 0,
              pack,
              profile: activeProfile,
              simpleMode: uiMode === "simple",
              sourceFallbacks,
              sourceMainModel,
              sourceProviders
            }
          ) : null,
          activeTab === "auxiliary" ? /* @__PURE__ */ jsx7(
            AuxiliaryEditor,
            {
              auxiliary: pack.auxiliary,
              disabled: !pack.scope.auxiliary,
              onChange: (nextAux) => updatePack((prev) => ({ ...prev, auxiliary: nextAux })),
              ownerConnectionId: activeConnId ?? void 0,
              profile: activeProfile,
              simpleMode: uiMode === "simple"
            }
          ) : null,
          activeTab === "delegation" ? /* @__PURE__ */ jsx7(
            DelegationEditor,
            {
              availableProfiles: availableProfilesOnActive,
              delegation: pack.delegation,
              disabled: !pack.scope.delegation,
              onChange: (nextDel) => updatePack((prev) => ({ ...prev, delegation: nextDel })),
              ownerConnectionId: activeConnId ?? void 0,
              profile: activeProfile,
              simpleMode: uiMode === "simple"
            }
          ) : null,
          activeTab === "moa" ? /* @__PURE__ */ jsx7(
            MoaEditor,
            {
              disabled: !pack.scope.moa,
              moa: pack.moa,
              onChange: (nextMoa) => updatePack((prev) => ({ ...prev, moa: nextMoa })),
              ownerConnectionId: activeConnId ?? void 0,
              profile: activeProfile,
              simpleMode: uiMode === "simple"
            }
          ) : null
        ] })
      ] }) })
    ] }),
    /* @__PURE__ */ jsx7(Dialog5, { onOpenChange: setSaveOpen, open: saveOpen, children: /* @__PURE__ */ jsxs7(DialogContent5, { children: [
      /* @__PURE__ */ jsxs7(DialogHeader5, { children: [
        /* @__PURE__ */ jsx7(DialogTitle5, { children: "Save preset" }),
        /* @__PURE__ */ jsx7(DialogDescription5, { children: "Save these settings for reuse. Presets exclude credential values." })
      ] }),
      /* @__PURE__ */ jsxs7("div", { className: "space-y-3 py-2", children: [
        /* @__PURE__ */ jsxs7("div", { children: [
          /* @__PURE__ */ jsx7("div", { className: "fmm-signal mb-1", children: "Preset name" }),
          /* @__PURE__ */ jsx7(
            Input6,
            {
              onChange: (e) => setSaveTitle(e.target.value),
              placeholder: "e.g. Kosmos Standard",
              value: saveTitle
            }
          )
        ] }),
        /* @__PURE__ */ jsxs7("div", { children: [
          /* @__PURE__ */ jsx7("div", { className: "fmm-signal mb-1", children: "Notes (optional)" }),
          /* @__PURE__ */ jsx7(
            Input6,
            {
              onChange: (e) => setSaveDesc(e.target.value),
              placeholder: "Optional short description",
              value: saveDesc
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ jsxs7(DialogFooter5, { children: [
        /* @__PURE__ */ jsx7(Button7, { onClick: () => setSaveOpen(false), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx7(Button7, { disabled: !saveTitle.trim(), onClick: handleConfirmSaveProfile, type: "button", children: "Save preset" })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx7(Dialog5, { onOpenChange: setImportOpen, open: importOpen, children: /* @__PURE__ */ jsxs7(DialogContent5, { className: "max-w-xl", children: [
      /* @__PURE__ */ jsxs7(DialogHeader5, { children: [
        /* @__PURE__ */ jsx7(DialogTitle5, { children: t("library.importBtn") }),
        /* @__PURE__ */ jsx7(DialogDescription5, { children: "Paste a YAML or JSON preset. Remove any private values before importing." })
      ] }),
      /* @__PURE__ */ jsxs7("div", { className: "space-y-2 py-2", children: [
        /* @__PURE__ */ jsx7(
          Textarea,
          {
            className: "fmm-mono fmm-textarea-import",
            onChange: (e) => setImportText(e.target.value),
            placeholder: "Paste preset YAML or JSON\u2026",
            value: importText
          }
        ),
        importError ? /* @__PURE__ */ jsx7("div", { className: "fmm-banner-danger", children: importError }) : null
      ] }),
      /* @__PURE__ */ jsxs7(DialogFooter5, { children: [
        /* @__PURE__ */ jsx7(Button7, { onClick: () => setImportOpen(false), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx7(Button7, { disabled: !importText.trim(), onClick: handleImport, type: "button", children: "Import preset" })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx7(Dialog5, { onOpenChange: (open) => !open && setExportPack(null), open: exportPack !== null, children: /* @__PURE__ */ jsxs7(DialogContent5, { className: "fmm-dialog-md", children: [
      /* @__PURE__ */ jsxs7(DialogHeader5, { children: [
        /* @__PURE__ */ jsxs7(DialogTitle5, { children: [
          "Export preset \xB7 ",
          exportPack?.title
        ] }),
        /* @__PURE__ */ jsxs7(DialogDescription5, { children: [
          "Secret-free portable bundle (raw API keys removed; only symbolic $",
          "{ENV_VAR}",
          " refs kept)."
        ] })
      ] }),
      exportPack ? /* @__PURE__ */ jsxs7("div", { className: "space-y-3 py-2", children: [
        /* @__PURE__ */ jsxs7("div", { className: "flex items-center justify-between", children: [
          /* @__PURE__ */ jsx7(
            SegmentedControl4,
            {
              onChange: setExportFormat,
              options: [
                { id: "yaml", label: "YAML" },
                { id: "json", label: "JSON" }
              ],
              sizing: "content",
              value: exportFormat
            }
          ),
          /* @__PURE__ */ jsx7(
            CopyButton,
            {
              appearance: "button",
              buttonSize: "xs",
              label: "Copy",
              showLabel: true,
              text: serializePack(exportPack, exportFormat)
            }
          )
        ] }),
        /* @__PURE__ */ jsx7("pre", { className: "fmm-export-pre", children: serializePack(exportPack, exportFormat) })
      ] }) : null,
      /* @__PURE__ */ jsx7(DialogFooter5, { children: /* @__PURE__ */ jsx7(Button7, { onClick: () => setExportPack(null), type: "button", variant: "outline", children: "Close" }) })
    ] }) }),
    /* @__PURE__ */ jsx7(Dialog5, { onOpenChange: (open) => !open && !renaming && setRenameTarget(null), open: renameTarget !== null, children: /* @__PURE__ */ jsxs7(DialogContent5, { children: [
      /* @__PURE__ */ jsxs7(DialogHeader5, { children: [
        /* @__PURE__ */ jsx7(DialogTitle5, { children: "Rename Saved preset" }),
        /* @__PURE__ */ jsxs7(DialogDescription5, { children: [
          'Updates the name of "',
          renameTarget?.title ?? "",
          '". Live agent configs are not modified.'
        ] })
      ] }),
      /* @__PURE__ */ jsxs7("div", { className: "space-y-2 py-2", children: [
        /* @__PURE__ */ jsx7("div", { className: "fmm-signal", children: "New preset name" }),
        /* @__PURE__ */ jsx7(
          Input6,
          {
            autoFocus: true,
            disabled: renaming,
            onChange: (e) => {
              setRenameTitle(e.target.value);
              if (renameError) setRenameError(null);
            },
            onKeyDown: (e) => {
              if (e.key === "Enter" && renameTitle.trim() && !renaming) {
                e.preventDefault();
                void handleConfirmRenameProfile();
              }
            },
            placeholder: "e.g. Kosmos Standard",
            value: renameTitle
          }
        ),
        renameError ? /* @__PURE__ */ jsx7("div", { className: "fmm-banner-danger", children: renameError }) : null
      ] }),
      /* @__PURE__ */ jsxs7(DialogFooter5, { children: [
        /* @__PURE__ */ jsx7(Button7, { disabled: renaming, onClick: () => setRenameTarget(null), type: "button", variant: "outline", children: "Cancel" }),
        /* @__PURE__ */ jsx7(
          Button7,
          {
            disabled: !renameTitle.trim() || renaming,
            onClick: () => void handleConfirmRenameProfile(),
            type: "button",
            children: renaming ? "Renaming\u2026" : "Rename preset"
          }
        )
      ] })
    ] }) }),
    /* @__PURE__ */ jsx7(
      ConfirmDialog,
      {
        confirmLabel: "Delete preset",
        description: `Remove saved preset "${deleteTargetName ?? ""}"? Live agent configs are not modified.`,
        destructive: true,
        onClose: () => setDeleteTargetName(null),
        onConfirm: async () => {
          if (!deleteTargetName) return;
          await deleteStoredPack(ctx, deleteTargetName);
          await qc.invalidateQueries({ queryKey: ["fmm-packs"] });
          host2.notify({ kind: "info", title: "Preset deleted", message: `Deleted "${deleteTargetName}"` });
          setDeleteTargetName(null);
        },
        open: deleteTargetName !== null,
        title: "Delete saved preset?"
      }
    ),
    /* @__PURE__ */ jsx7(
      ConfirmDialog,
      {
        confirmLabel: "Restore Backup",
        description: restoreTarget ? `Restore ${restoreTarget.handle || restoreTarget.profile} to its backup from ${new Date(
          restoreTarget.created_at
        ).toLocaleString()}? This replaces the backed-up sections, including any later edits. It does not uninstall plugins.` : "",
        onClose: () => setRestoreTarget(null),
        onConfirm: async () => {
          if (!restoreTarget) return;
          const res = await rollbackSnapshot(restoreTarget, targets);
          if (res.ok) {
            host2.notify({ kind: "success", title: "Backup Restored", message: res.message });
            void fleetQuery.refetch();
            void snapshotsQuery.refetch();
          } else {
            host2.notifyError(res.message, "Restore Failed");
          }
          setRestoreTarget(null);
        },
        open: restoreTarget !== null,
        title: "Restore Agent Backup?"
      }
    ),
    /* @__PURE__ */ jsx7(
      PushDrawer,
      {
        ctx,
        inspections,
        loadingFleet: fleetQuery.isFetching,
        onInspectionsUpdated: upsertInspections,
        onOpenChange: (open) => pushDrawerAtom.set(open),
        onPushCompleted: () => {
          void fleetQuery.refetch();
          void snapshotsQuery.refetch();
        },
        onRefreshFleet: () => {
          void fleetQuery.refetch();
        },
        open: pushOpen && hasSource && !loadingAgent,
        pack,
        simpleMode: uiMode === "simple",
        sourceAgentKey: selectedAgentKey || void 0,
        sourceFallbacks,
        sourceMainModel,
        sourcePlugins
      }
    )
  ] });
}

// src-desktop/i18n.ts
var MATRIX_BASE_BUNDLES = {
  en: {
    plugin: {
      title: "Fleet Model Matrix",
      subtitle: "Compare and sync model settings across your Hermes agents.",
      navLabel: "Model Matrix",
      paletteOpen: "Open Fleet Model Matrix",
      palettePush: "Fleet Model Matrix: Review changes",
      targetSingular: "Profile",
      targetPlural: "Profiles",
      machineSingular: "Gateway",
      machinePlural: "Gateways"
    },
    library: {
      title: "Saved presets",
      searchPlaceholder: "Filter presets or backups\u2026",
      captureBtn: "Load Agent\u2026",
      newPackBtn: "New preset",
      importBtn: "Import YAML / JSON",
      exportBtn: "Export",
      packsTab: "Presets",
      historyTab: "Backups",
      emptyPacks: "No saved presets yet",
      emptyPacksDesc: "Load any agent above, tweak its models, and choose Save preset to keep a reusable preset.",
      emptySnapshots: "No backups recorded yet",
      emptySnapshotsDesc: "A backup is saved automatically before every push."
    },
    workspace: {
      scopeLabel: "Sync sections",
      mergeLabel: "Sync Mode",
      mergeReplace: "Exact Sync",
      mergePatch: "Merge Only",
      pushCta: "Review changes\u2026",
      savePack: "Save preset\u2026",
      unsavedChanges: "Edited",
      saved: "Saved",
      tabPrimary: "Main & Fallbacks",
      tabAuxiliary: "Auxiliary",
      tabDelegation: "Delegation",
      tabMoa: "Mixture of Agents",
      tabDrift: "Fleet",
      optInWarning: "Include the main model only if you want to change how an agent replies.",
      activeSessionNote: "Use /new or /reset to pick up new delegation routes in an existing chat."
    },
    push: {
      title: "Review changes",
      subtitle: "Select agents to compare their current settings.",
      targetsHeading: "Destination agents",
      groupsLabel: "Groups",
      saveGroupBtn: "Save group",
      preflightHeading: "Readiness",
      diffHeading: "Summary",
      runPush: "Apply changes",
      pushing: "Syncing\u2026",
      tierABadge: "Direct",
      tierBBadge: "CLI"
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
var styles_default = "/* Fleet Model Matrix \u2014 Semantic-token-only flat layout (DESIGN.md) */\n\n.fmm-root {\n  display: flex;\n  flex-direction: column;\n  height: 100%;\n  min-height: 0;\n  padding: 12px 24px 16px;\n  color: var(--ui-text-primary, var(--portal-text-primary));\n  font-family: var(--portal-font-body, inherit);\n}\n\n.fmm-panel-body {\n  display: flex;\n  flex: 1 1 0%;\n  min-height: 0;\n  flex-direction: row;\n  gap: 20px;\n  overflow: hidden;\n  padding-top: 12px;\n}\n\n.fmm-rail-col {\n  width: 260px;\n  flex: 0 0 260px;\n  display: flex;\n  flex-direction: column;\n  min-height: 0;\n}\n\n.fmm-panel-list {\n  width: 100% !important;\n  min-height: 0;\n  flex: 1 1 auto;\n}\n\n.fmm-dialog-wide {\n  max-width: 58rem !important;\n  max-height: calc(100dvh - 2rem);\n  width: calc(100vw - 32px);\n}\n\n.fmm-dialog-md {\n  max-width: 42rem !important;\n  width: calc(100vw - 32px);\n}\n\n.fmm-detail-min-w {\n  min-width: 14rem;\n}\n\n.fmm-mono-truncate {\n  min-width: 0;\n  max-width: 16rem;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.fmm-catalog-popover {\n  width: 22rem;\n  padding: 0;\n}\n\n.fmm-push-scroll {\n  max-height: min(65vh, calc(100dvh - 14rem));\n  padding-right: 8px;\n}\n\n.fmm-textarea-import {\n  min-height: 14rem;\n  font-size: 0.75rem;\n}\n\n.fmm-textarea-export {\n  min-height: 16rem;\n  font-size: 0.75rem;\n}\n\n.fmm-meta-caption {\n  font-size: 0.7rem;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n}\n\n.fmm-meta-micro {\n  font-size: 0.68rem;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n}\n\n.fmm-stage-header {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 12px 16px;\n  padding: 16px 20px 12px;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-display-title {\n  margin: 0;\n  font-family: var(--portal-font-display, inherit);\n  font-size: var(--portal-type-display-lg-size, 1.875rem);\n  font-weight: var(--portal-weight-display, 400);\n  letter-spacing: var(--portal-tracking-display, -0.02em);\n  line-height: 1.15;\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-subtitle {\n  margin: 4px 0 0;\n  font-size: var(--portal-type-ui-size, 0.875rem);\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n}\n\n.fmm-header-controls {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 10px;\n}\n\n.fmm-scope-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px 16px;\n  padding: 10px 20px;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-scope-pills {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n}\n\n.fmm-scope-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 28px;\n  padding: 0 10px;\n  border-radius: var(--portal-radius-control, 3px);\n  border: 1px solid var(--ui-stroke-secondary, var(--portal-stroke-hairline));\n  background: transparent;\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n  font-size: 0.75rem;\n  font-weight: 500;\n  cursor: pointer;\n  transition: background-color var(--portal-motion-fast, 120ms) var(--portal-ease, ease-out);\n}\n\n.fmm-scope-chip:hover {\n  transition: none;\n  background: var(--portal-surface-row-hover, var(--ui-row-hover-background));\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-scope-chip[data-active='true'] {\n  background: var(--portal-surface-brand-selected, var(--ui-row-active-background));\n  border-color: var(--portal-text-brand, var(--ui-accent));\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-scope-chip[data-optin='true'] {\n  border-style: dashed;\n}\n\n.fmm-mono {\n  font-family: var(--portal-font-mono, monospace);\n}\n\n.fmm-signal {\n  font-family: var(--portal-font-signal, var(--portal-font-mono, monospace));\n  font-size: var(--portal-type-caption-size, 0.75rem);\n  letter-spacing: var(--portal-tracking-caption, 0.06em);\n  text-transform: uppercase;\n  color: var(--ui-text-quaternary, var(--portal-text-quaternary));\n}\n\n.fmm-workspace-body {\n  display: flex;\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow: hidden;\n  padding: 0 16px;\n}\n\n.fmm-rail {\n  width: 260px;\n  flex: 0 0 260px;\n  display: flex;\n  flex-direction: column;\n  min-height: 0;\n  padding: 14px 14px 16px 4px;\n  border-right: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-rail-actions {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  margin-bottom: 10px;\n}\n\n.fmm-rail-row-sub {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  margin-top: 2px;\n  font-size: 0.6875rem;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n}\n\n.fmm-main-stage {\n  flex: 1 1 auto;\n  min-width: 0;\n  min-height: 0;\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  padding: 12px 4px 16px 20px;\n}\n\n.fmm-tabs-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding-bottom: 10px;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-tabs-bar [role='tablist'] {\n  flex-wrap: wrap;\n  height: auto;\n  max-width: 100%;\n}\n\n.fmm-tab-content {\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow-y: auto;\n  padding: 18px 2px 32px;\n}\n\n/* Flat section rhythm \u2014 Rows, Not Cards-in-Cards */\n.fmm-section {\n  margin-bottom: 24px;\n}\n\n.fmm-section-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  margin-bottom: 8px;\n}\n\n.fmm-section-title {\n  margin: 0;\n  font-size: var(--portal-type-section-size, 0.875rem);\n  font-weight: 600;\n  color: var(--ui-text-primary, var(--portal-text-primary));\n}\n\n.fmm-flat-group {\n  background: var(--ui-bg-card, var(--portal-surface-card));\n  border-radius: var(--portal-radius-card, 4px);\n  padding: 0 14px;\n}\n\n.fmm-flat-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px 14px;\n  padding: 11px 0;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-flat-row:last-child {\n  border-bottom: none;\n}\n\n.fmm-flat-row:hover {\n  background: transparent;\n}\n\n.fmm-toolbar-strip {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 10px 14px;\n  margin-bottom: 20px;\n  background: var(--ui-bg-card, var(--portal-surface-card));\n  border-radius: var(--portal-radius-card, 4px);\n}\n\n.fmm-picker-row > :not(.fmm-slot-trigger) { flex-shrink: 0; }\n.fmm-tier-select { min-width: 7rem; }\n.fmm-slot-trigger {\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  min-width: 0;\n  max-width: 100%;\n  overflow: hidden;\n  min-height: 32px;\n  padding: 4px 10px;\n  border-radius: var(--portal-radius-control, 3px);\n  border: 1px solid var(--ui-stroke-secondary, var(--portal-stroke-hairline));\n  background: var(--portal-surface-control, transparent);\n  color: var(--ui-text-primary, var(--portal-text-primary));\n  font-size: 0.78rem;\n  cursor: pointer;\n  transition: background-color var(--portal-motion-fast, 120ms) var(--portal-ease, ease-out);\n}\n\n.fmm-slot-trigger:hover {\n  transition: none;\n  background: var(--portal-surface-control-hover, var(--portal-surface-row-hover));\n}\n\n.fmm-slot-trigger[data-auto='true'] {\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n}\n\n.fmm-banner-warn {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 10px 12px;\n  border-radius: var(--portal-radius-card, 4px);\n  background: var(--portal-badge-warn-fill, var(--portal-surface-card));\n  color: var(--portal-status-attention, var(--ui-text-primary));\n  font-size: 0.78rem;\n}\n\n.fmm-banner-danger {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 10px 12px;\n  border-radius: var(--portal-radius-card, 4px);\n  background: var(--portal-surface-danger, var(--portal-surface-card));\n  border: 1px solid var(--portal-stroke-danger, var(--ui-stroke-secondary));\n  color: var(--portal-text-danger, var(--ui-text-primary));\n  font-size: 0.78rem;\n}\n\n.fmm-banner-info {\n  display: flex;\n  align-items: flex-start;\n  gap: 10px;\n  padding: 10px 12px;\n  border-radius: var(--portal-radius-card, 4px);\n  background: var(--portal-surface-brand-card, var(--ui-bg-card));\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n  font-size: 0.78rem;\n}\n\n.fmm-table-wrap {\n  width: 100%;\n  overflow-x: auto;\n  background: var(--ui-bg-card, var(--portal-surface-card));\n  border-radius: var(--portal-radius-card, 4px);\n}\n\n.fmm-table {\n  width: 100%;\n  border-collapse: collapse;\n  font-size: 0.8125rem;\n}\n\n.fmm-table th {\n  text-align: left;\n  padding: 10px 12px;\n  font-family: var(--portal-font-signal, var(--portal-font-mono, monospace));\n  font-size: 0.7rem;\n  font-weight: 500;\n  text-transform: uppercase;\n  letter-spacing: 0.06em;\n  color: var(--ui-text-quaternary, var(--portal-text-quaternary));\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-table td {\n  padding: 10px 12px;\n  vertical-align: middle;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-table tr:last-child td {\n  border-bottom: none;\n}\n\n.fmm-table tr:hover td {\n  background: var(--portal-surface-row-hover, transparent);\n}\n\n.fmm-diff-line {\n  display: grid;\n  grid-template-columns: 70px minmax(160px, 1fr) minmax(120px, 1fr) minmax(120px, 1fr);\n  gap: 8px;\n  padding: 6px 8px;\n  font-family: var(--portal-font-mono, monospace);\n  font-size: 0.72rem;\n  border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n}\n\n.fmm-diff-line:last-child {\n  border-bottom: none;\n}\n\n.fmm-diff-added {\n  color: var(--ui-green, var(--portal-status-online));\n}\n\n.fmm-diff-removed {\n  color: var(--portal-text-danger, var(--ui-text-primary));\n}\n\n.fmm-diff-changed {\n  color: var(--portal-status-attention, var(--ui-text-primary));\n}\n\n.fmm-flow-connector {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  padding: 8px 0 8px 14px;\n  color: var(--ui-text-tertiary, var(--portal-text-tertiary));\n  font-size: 0.75rem;\n}\n\n.fmm-flow-line {\n  width: 1px;\n  height: 18px;\n  background: var(--ui-stroke-secondary, var(--portal-stroke-hairline));\n}\n\n/* Responsive layouts: Medium (640-1023px) & Compact (<640px) */\n@media (max-width: 960px) {\n  .fmm-panel-body {\n    flex-direction: column !important;\n    gap: 16px;\n    overflow-y: auto;\n  }\n\n  .fmm-rail-col {\n    width: 100%;\n    flex: 0 0 auto;\n    max-height: 280px;\n  }\n\n  .fmm-workspace-body {\n    flex-direction: column;\n    overflow-y: auto;\n  }\n\n  .fmm-rail {\n    width: 100%;\n    flex: 0 0 auto;\n    max-height: 280px;\n    border-right: none;\n    border-bottom: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n    padding: 12px 0;\n  }\n\n  .fmm-main-stage {\n    padding: 12px 0 24px;\n    overflow: visible;\n  }\n}\n\n@media (max-width: 639px) {\n  .fmm-root {\n    padding: 10px 12px 14px;\n  }\n\n  .fmm-stage-header {\n    padding: 12px 14px;\n  }\n\n  .fmm-scope-bar {\n    padding: 8px 14px;\n  }\n\n  .fmm-workspace-body {\n    padding: 0 12px;\n  }\n\n  .fmm-diff-line {\n    grid-template-columns: 1fr;\n    gap: 2px;\n  }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .fmm-scope-chip,\n  .fmm-slot-trigger {\n    transition: none;\n  }\n}\n\n/* Comparison stays inside the dialog and uses the current Hermes theme. */\n.fmm-change-list, .fmm-preview-note {\n  margin: 8px 0 0 30px;\n  font-size: 0.8125rem;\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n}\n.fmm-change-list summary {\n  cursor: pointer;\n  width: fit-content;\n  color: var(--ui-text-primary, var(--portal-text-primary));\n  font-weight: 500;\n}\n.fmm-comparison {\n  display: grid;\n  grid-template-columns: 1fr 1fr 1fr;\n  gap: 14px;\n  padding: 10px 4px;\n  border-top: 1px solid var(--ui-stroke-tertiary, var(--portal-stroke-divider));\n  overflow-wrap: anywhere;\n}\n.fmm-comparison-header {\n  margin-top: 10px;\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n}\n.fmm-comparison small { display: block; margin-top: 3px; }\n.fmm-comparison pre {\n  min-width: 0;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n  font-family: var(--portal-font-mono, monospace);\n  font-size: 0.75rem;\n  margin: 0;\n}\n.fmm-comparison pre:last-child {\n  color: var(--ui-text-primary, var(--portal-text-primary));\n  font-weight: 500;\n}\n.fmm-push-summary {\n  font-size: 0.8125rem;\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n  margin-right: auto;\n  align-self: center;\n}\n.fmm-sync-policy {\n  display: flex;\n  gap: 10px;\n  align-items: center;\n  flex-wrap: wrap;\n  padding: 10px 20px;\n  font-size: 0.8125rem;\n  color: var(--ui-text-secondary, var(--portal-text-secondary));\n}\n.fmm-dialog-wide .fmm-banner-warn, .fmm-dialog-wide .fmm-banner-danger { flex-wrap: wrap; }\n.fmm-dialog-wide .fmm-banner-warn > span, .fmm-dialog-wide .fmm-banner-danger > span {\n  min-width: min(100%, 16rem);\n  overflow-wrap: anywhere;\n}\n.fmm-tabs-bar { overflow-x: auto; }\n@media (max-width: 640px) {\n  .fmm-change-list, .fmm-preview-note { margin-left: 0; }\n  .fmm-comparison { grid-template-columns: minmax(0,1fr); gap: 8px; }\n  .fmm-comparison-header { display: none; }\n  .fmm-comparison pre::before { content: attr(aria-label) '  '; font-family: inherit; font-weight: 600; }\n}\n";

// src-desktop/index.tsx
import { jsx as jsx8, jsxs as jsxs8 } from "react/jsx-runtime";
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
  return /* @__PURE__ */ jsxs8("div", { className: "space-y-4", children: [
    /* @__PURE__ */ jsxs8("div", { className: "fmm-flat-group", children: [
      /* @__PURE__ */ jsx8("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx8("div", { className: "w-full", children: /* @__PURE__ */ jsx8(
        ListRow5,
        {
          action: /* @__PURE__ */ jsxs8(Button8, { onClick: () => host3.navigate(ROUTE_PATH), size: "sm", type: "button", variant: "default", children: [
            /* @__PURE__ */ jsx8(Codicon8, { name: "layers", size: "0.85rem" }),
            /* @__PURE__ */ jsx8("span", { children: "Open Model Matrix" })
          ] }),
          description: "Compare model settings across agents, save presets and restore backups.",
          title: "Fleet Model Matrix Workspace"
        }
      ) }) }),
      /* @__PURE__ */ jsx8("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx8("div", { className: "w-full", children: /* @__PURE__ */ jsx8(
        ListRow5,
        {
          action: /* @__PURE__ */ jsxs8(
            Button8,
            {
              onClick: () => {
                openPushDrawerAtom.set(true);
                host3.navigate(ROUTE_PATH);
              },
              size: "sm",
              type: "button",
              variant: "outline",
              children: [
                /* @__PURE__ */ jsx8(Codicon8, { name: "cloud-upload", size: "0.85rem" }),
                /* @__PURE__ */ jsx8("span", { children: "Review changes\u2026" })
              ]
            }
          ),
          description: "Choose destinations and see what will change before you apply settings.",
          title: "Compare agents"
        }
      ) }) })
    ] }),
    /* @__PURE__ */ jsxs8("div", { className: "fmm-banner-info", children: [
      /* @__PURE__ */ jsx8(Codicon8, { name: "info", size: "0.9rem" }),
      /* @__PURE__ */ jsx8("span", { children: "Use /new or /reset to pick up new delegation routes in an existing chat." })
    ] })
  ] });
}
var plugin = {
  id: PLUGIN_ID,
  name: "Fleet Model Matrix",
  description: "Load, edit, save, push, and roll back Auxiliary, Delegation, and MoA model routing across local profiles and connected machines.",
  register(ctx) {
    const disposeStyles = injectStyles();
    ctx.onDispose(disposeStyles);
    ctx.i18n.register(MATRIX_BASE_BUNDLES, MATRIX_SHELL_WORDING);
    ctx.register({
      id: "route",
      area: ROUTES_AREA,
      title: "Fleet Model Matrix",
      data: { path: ROUTE_PATH },
      render: () => /* @__PURE__ */ jsx8(MatrixWorkspace, { ctx, pushDrawerAtom: openPushDrawerAtom })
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
      run: () => host3.navigate(ROUTE_PATH)
    };
    const pushContrib = {
      id: "palette-push",
      label: ctx.i18n.t("plugin.palettePush"),
      keywords: ["push", "fleet", "sync", "model", "matrix"],
      run: () => {
        openPushDrawerAtom.set(true);
        host3.navigate(ROUTE_PATH);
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
      render: () => /* @__PURE__ */ jsx8(MatrixSettingsPage, {})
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
