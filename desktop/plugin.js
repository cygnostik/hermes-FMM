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

// src-desktop/model-route.ts
function explicitRoute(provider2, model) {
  if (typeof provider2 !== "string" || typeof model !== "string") return;
  const p = provider2.trim();
  const m = model.trim();
  if (p && p.toLowerCase() !== "auto" && m) return { provider: p, model: m };
}
var PORTABLE = {
  model: [],
  auxiliary: [
    "timeout",
    "download_timeout",
    "no_progress_timeout",
    "enabled",
    "model_upgrade_enabled",
    "prefer_fast_model",
    "language",
    "max_input_tokens",
    "fallback_chain"
  ],
  delegation: [
    "backend",
    "backends",
    "fallback_providers",
    "max_concurrent_children",
    "max_iterations",
    "max_spawn_depth",
    "child_timeout_seconds",
    "max_summary_chars",
    "inherit_mcp_toolsets"
  ],
  option: ["name", "description", "fallback_providers"],
  fallback: [],
  moa: ["enabled"]
};
function portableFields(kind, current) {
  return Object.fromEntries(Object.entries(current).filter(([key]) => PORTABLE[kind].includes(key)));
}
var GOOGLE = ["google", "gemini", "google-ai-studio", "google-ai-ultra", "google-gemini-cli", "vertex", "vertex-ai"];
var CODEX = ["openai-codex", "codex"];
var OPENAI = ["openai", "openai-api"];
var ANTHROPIC = ["anthropic", "claude", "anthropic-oauth"];
var HOSTS = /* @__PURE__ */ new Map([
  ["chatgpt.com", CODEX],
  ["chat.openai.com", CODEX],
  ["api.openai.com", OPENAI],
  ["api.anthropic.com", ANTHROPIC],
  ["openrouter.ai", ["openrouter"]],
  ["api.deepseek.com", ["deepseek"]],
  ["api.x.ai", ["xai", "x-ai"]],
  ["api.groq.com", ["groq"]],
  ["api.mistral.ai", ["mistral"]],
  ["api.together.xyz", ["together", "together-ai"]]
]);
function isWireAlias(key) {
  if (key === "base_url" || key === "api_mode") return false;
  return /^(baseurl|url|apibase|apibaseurl|apiurl|endpoint|endpointurl|apimode|api|transport)$/.test(
    key.toLowerCase().replace(/[^a-z0-9]/g, "")
  );
}
function endpointIdentity(value) {
  if (typeof value !== "string" || /[\s\p{C}\\@?#]|\$\{/u.test(value)) return;
  const match = /^https?:\/\/([a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d+)?(\/.*)?$/i.exec(value);
  if (!match) return;
  try {
    const url = new URL(value);
    const host4 = match[1].toLowerCase().replace(/\.+$/, "");
    if (host4) return `${url.protocol}//${host4}${url.port ? ":" + url.port : ""}${(match[2] ?? "").replace(/\/$/, "")}`;
  } catch {
    return void 0;
  }
}
var STUB_MODES = /* @__PURE__ */ new Set([
  "chat_completions",
  "anthropic_messages",
  "codex_responses",
  "responses",
  "google_genai",
  "gemini",
  "google_generative_ai"
]);
function safeStubMode(value) {
  return typeof value === "string" && STUB_MODES.has(value);
}
function providerStubWire(slug2, stub) {
  const urls = [stub.api, stub.url, stub.base_url].filter((v) => v !== void 0 && v !== "").map(endpointIdentity);
  const modes = [stub.api_mode, stub.transport].filter((v) => v !== void 0 && v !== "");
  if (urls.includes(void 0) || !modes.every(safeStubMode) || new Set(urls).size > 1 || new Set(modes).size > 1) return;
  if (Object.entries(stub).some(([key, value]) => isWireAlias(key) && !["api", "url", "transport"].includes(key) && value !== "")) return;
  const wire = { base_url: urls[0] ?? "", api_mode: modes[0] ?? "" };
  if (!hasForeignWire("fallback", slug2.trim().toLowerCase().replace(/^custom:/, ""), wire)) return wire;
}
function hasForeignWire(kind, provider2, route) {
  const p = provider2.toLowerCase();
  if (kind === "model" && "model" in route && route.model) return true;
  if ("daybreak" in route && route.daybreak === true && p !== "openai-codex") return true;
  if (Object.entries(route).some(([key, v]) => v != null && v !== "" && isWireAlias(key))) return true;
  if ("base_url" in route && route.base_url !== "") {
    const url = endpointIdentity(route.base_url);
    if (!url) return true;
    const host4 = new URL(url).hostname;
    const owners = host4.endsWith(".googleapis.com") ? GOOGLE : HOSTS.get(host4);
    if (owners && !owners.includes(p) && p !== "custom" && p !== "local") return true;
  }
  if (!("api_mode" in route) || route.api_mode === "") return false;
  const mode = route.api_mode;
  if (typeof mode !== "string" || !/^[a-z][a-z0-9_]*$/.test(mode)) return true;
  if (CODEX.includes(p)) return mode !== "codex_responses";
  if (GOOGLE.includes(p)) return !["chat_completions", "google_genai", "gemini", "google_generative_ai"].includes(mode);
  if (OPENAI.includes(p)) return !["chat_completions", "codex_responses", "responses"].includes(mode);
  if (ANTHROPIC.includes(p)) return mode !== "anthropic_messages";
  return mode === "codex_responses" && [...HOSTS.values()].some((owners) => owners.includes(p));
}
function freshRoute(kind, current) {
  const patchable = kind === "model" || kind === "auxiliary" || kind === "delegation";
  return { ...portableFields(kind, current), ...patchable ? { base_url: "", api_mode: "" } : {} };
}
function bindRoute(kind, current, pick) {
  const route = explicitRoute(pick.provider, pick.model);
  if (!route) return current;
  const keep = typeof current.provider === "string" && current.provider.trim() === route.provider && !hasForeignWire(kind, route.provider, current);
  const next = keep ? current : freshRoute(kind, current);
  return {
    ...next,
    provider: route.provider,
    ...kind === "model" ? { default: route.model } : { model: route.model },
    ...pick.reasoning_effort !== void 0 ? { reasoning_effort: pick.reasoning_effort } : {},
    ...kind === "option" && pick.service_tier !== void 0 ? { service_tier: pick.service_tier } : {}
  };
}
function resetRoute(kind, current) {
  return {
    ...freshRoute(kind, current),
    provider: kind === "auxiliary" ? "auto" : "",
    model: "",
    ..."reasoning_effort" in current ? { reasoning_effort: "" } : {}
  };
}
function editWire(kind, current, patch) {
  const priorMode = "api_mode" in current ? current.api_mode : "";
  const url = typeof patch.base_url === "string" ? patch.base_url : current.base_url;
  const moved = (url ?? "") !== (current.base_url ?? "");
  const mode = typeof patch.api_mode === "string" ? patch.api_mode : moved ? "" : priorMode;
  if (!moved && (mode ?? "") === (priorMode ?? "")) return current;
  const identity = kind === "model" ? { default: current.default } : { model: current.model };
  return {
    ...portableFields(kind, current),
    provider: current.provider,
    ...identity,
    ..."reasoning_effort" in current ? { reasoning_effort: current.reasoning_effort } : {},
    base_url: url ?? "",
    api_mode: mode ?? ""
  };
}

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
var SECRET_KEYS = new Set([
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
  "agent_key",
  "authorization",
  "credentials",
  "cookie",
  "bearer",
  "passwd",
  "jwt"
].map((key) => key.replaceAll("_", "")));
var ALLOWED_PROVIDER_STUB_KEYS = /* @__PURE__ */ new Set([
  "api",
  "url",
  "base_url",
  "api_mode",
  "transport",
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
function catalogStub(row) {
  return isPlainObject(row) && !("model" in row || "default" in row || "provider" in row) && (Array.isArray(row.models) || isPlainObject(row.models) || typeof row.discover_models === "boolean");
}
function stripSecrets(input, context) {
  if (!context && isPlainObject(input)) {
    if (catalogStub(input)) context = "stub";
    else if (Object.entries(input).every(([key, value]) => !Object.hasOwn(defaultScope(), key) && !SECRET_KEYS.has(key.toLowerCase().replace(/[^a-z0-9]/g, "")) && !isWireAlias(key) && catalogStub(value))) context = "providers";
  }
  return scrub(input, context);
}
function scrub(input, context) {
  if (Array.isArray(input)) {
    return input.map((item) => scrub(item));
  }
  if (!isPlainObject(input)) {
    return input;
  }
  if (context === "providers") {
    return Object.fromEntries(Object.entries(input).map(([slug2, stub]) => [slug2, scrub(stub, "stub")]));
  }
  const out = {};
  const route = context === "stub" || "provider" in input || "model" in input || "default" in input || "api" in input || "base_url" in input || "api_mode" in input;
  for (const [k, v] of Object.entries(input)) {
    const field = k.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (field === "keyenv" || field === "apikeyenv") {
      if (typeof v === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) out[k] = v;
      continue;
    }
    if (context === "stub" && (k === "api" || k === "url" || k === "base_url")) {
      out[k] = v === "" || endpointIdentity(v) ? v : "[redacted endpoint]";
      continue;
    }
    if (context === "stub" && (k === "api_mode" || k === "transport")) {
      out[k] = v === "" || safeStubMode(v) ? v : "[redacted transport]";
      continue;
    }
    if ((field === "transport" || field === "api") && v != null && v !== "") {
      out[k] = "[redacted transport]";
      continue;
    }
    if ((k === "base_url" || isWireAlias(k)) && v != null && v !== "" && !endpointIdentity(v)) {
      out[k] = "[redacted endpoint]";
      continue;
    }
    const authHeader = /(?:auth|authorization|key|bearer|token|credential)headers?$/.test(field);
    if (SECRET_KEYS.has(field) || authHeader || /^(auth|oauth|passphrase)$/.test(field) || route && /^key$|(?:apikey|accesskey|token|password|secret|credential|authorization|auth)$/.test(field)) {
      if (typeof v === "string" && ENV_VAR_TEMPLATE_RE.test(v.trim())) {
        out[k] = v.trim();
      } else {
        out[k] = "";
      }
      continue;
    }
    if (/headers?$/.test(field)) {
      const cleanHeaders = {};
      for (const [hk, hv] of Object.entries(isPlainObject(v) ? v : {})) {
        if (/auth|key|token|secret|cookie|bearer|credential|password/i.test(hk)) {
          cleanHeaders[hk] = typeof hv === "string" && ENV_VAR_TEMPLATE_RE.test(hv.trim()) ? hv.trim() : "";
        } else {
          cleanHeaders[hk] = scrub(hv);
        }
      }
      out[k] = cleanHeaders;
      continue;
    }
    out[k] = scrub(v, k === "providers" && isPlainObject(v) ? "providers" : void 0);
  }
  return out;
}
function allowedEffortsForModel(provider2, model) {
  const p = provider2.trim().toLowerCase();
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
function clampThinkingEffort(provider2, model, effort) {
  const raw = effort === false ? "none" : typeof effort === "string" ? effort.trim().toLowerCase() : "";
  if (!raw) return "";
  const allowed = allowedEffortsForModel(provider2, model);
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
function validateThinkingEffort(provider2, model, effort, path) {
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
  const allowed = allowedEffortsForModel(provider2, model);
  if (!allowed.includes(raw)) {
    const suggested = clampThinkingEffort(provider2, model, raw);
    return [
      {
        severity: "warning",
        path,
        code: "thinking_bounds",
        message: `Model "${model || provider2}" clamps reasoning_effort="${raw}" to "${suggested}" at request time (allowed: ${allowed.filter(Boolean).join(", ")}).`,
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
  const next = resetRoute("auxiliary", current);
  if (slotKey === "moa_reference" || slotKey === "moa_aggregator") {
    delete next.reasoning_effort;
  }
  return next;
}
function normalizeSingleAuxSlot(slotKey, rawSlot, includeDefaults) {
  const base = includeDefaults ? defaultAuxSlot(slotKey) : {};
  const merged = { ...base, ...stripSecrets(rawSlot) };
  if ("provider" in merged) {
    const provider2 = typeof merged.provider === "string" ? merged.provider.trim() : "";
    merged.provider = !provider2 || provider2.toLowerCase() === "auto" ? "auto" : provider2;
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
function routeOverrides(raw) {
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "string") continue;
    if (key === "base_url" || key === "api_mode" || isWireAlias(key)) out[key] = value.trim();
  }
  return out;
}
function normalizeModelMapOption(raw) {
  if (!isPlainObject(raw)) return null;
  const opt = deepClone(stripSecrets(raw));
  const name = typeof opt.name === "string" ? opt.name.trim() : "";
  const model = typeof opt.model === "string" ? opt.model.trim() : "";
  const provider2 = typeof opt.provider === "string" ? opt.provider.trim() : "";
  const daybreak = opt.daybreak === true;
  const normalized = {
    ...opt,
    name,
    description: typeof opt.description === "string" ? opt.description : "",
    provider: provider2,
    model,
    base_url: typeof opt.base_url === "string" ? opt.base_url : "",
    api_mode: typeof opt.api_mode === "string" ? opt.api_mode : "",
    reasoning_effort: opt.reasoning_effort === false ? "none" : typeof opt.reasoning_effort === "string" ? opt.reasoning_effort : "",
    service_tier: typeof opt.service_tier === "string" ? opt.service_tier : "",
    daybreak
  };
  if (Array.isArray(opt.fallback_providers)) {
    normalized.fallback_providers = opt.fallback_providers.filter(isPlainObject).map((fb) => ({
      ...routeOverrides(fb),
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
  const out = {
    ...routeOverrides(src),
    backend: typeof src.backend === "string" && src.backend.trim() ? src.backend.trim() : "default",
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
  if ("provider" in src) {
    const provider2 = typeof src.provider === "string" ? src.provider.trim() : "";
    out.provider = provider2.toLowerCase() === "auto" ? "" : provider2;
  }
  if ("model" in src) out.model = typeof src.model === "string" ? src.model.trim() : "";
  if ("reasoning_effort" in src) {
    out.reasoning_effort = src.reasoning_effort === false ? "none" : typeof src.reasoning_effort === "string" ? src.reasoning_effort : "";
  }
  if ("fallback_providers" in src) {
    out.fallback_providers = Array.isArray(src.fallback_providers) ? src.fallback_providers : null;
  }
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
    reference_models: [{ provider: "", model: "", reasoning_effort: "", enabled: true }],
    aggregator: { provider: "", model: "", reasoning_effort: "" },
    reference_temperature: null,
    aggregator_temperature: null,
    reference_timeout: null,
    degraded_reference_policy: "loud",
    fanout: "user_turn"
  };
}
function hasFlatMoa(src) {
  return Array.isArray(src.reference_models) && src.reference_models.length > 0 || isPlainObject(src.aggregator) && Object.keys(src.aggregator).length > 0;
}
function normalizeMoa(raw) {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {};
  const presets = {};
  if (isPlainObject(src.presets)) {
    for (const [k, v] of Object.entries(src.presets)) {
      if (!isPlainObject(v)) continue;
      const refs = Array.isArray(v.reference_models) ? v.reference_models.filter(isPlainObject).map((r) => ({
        ...routeOverrides(r),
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
          ...routeOverrides(rawAgg),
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
  if (!Object.keys(presets).length && hasFlatMoa(src)) {
    const refs = Array.isArray(src.reference_models) ? src.reference_models.filter(isPlainObject).map((r) => ({
      ...routeOverrides(r),
      provider: typeof r.provider === "string" ? r.provider.trim() : "",
      model: typeof r.model === "string" ? r.model.trim() : "",
      reasoning_effort: r.reasoning_effort === false ? "none" : typeof r.reasoning_effort === "string" ? r.reasoning_effort : "",
      enabled: r.enabled !== false
    })) : [];
    const rawAgg = isPlainObject(src.aggregator) ? src.aggregator : {};
    presets.default = {
      enabled: src.enabled !== false,
      reference_models: refs,
      aggregator: {
        ...routeOverrides(rawAgg),
        provider: typeof rawAgg.provider === "string" ? rawAgg.provider.trim() : "",
        model: typeof rawAgg.model === "string" ? rawAgg.model.trim() : "",
        reasoning_effort: rawAgg.reasoning_effort === false ? "none" : typeof rawAgg.reasoning_effort === "string" ? rawAgg.reasoning_effort : ""
      },
      reference_temperature: typeof src.reference_temperature === "number" ? src.reference_temperature : null,
      aggregator_temperature: typeof src.aggregator_temperature === "number" ? src.aggregator_temperature : null,
      reference_timeout: typeof src.reference_timeout === "number" ? src.reference_timeout : null,
      degraded_reference_policy: src.degraded_reference_policy === "silent" ? "silent" : "loud",
      fanout: normalizeMoaFanout(src.fanout)
    };
  }
  const presetNames = Object.keys(presets);
  const defaultPreset = typeof src.default_preset === "string" && presetNames.includes(src.default_preset) ? src.default_preset : presetNames[0] ?? "";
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
  for (const [slug2, val] of Object.entries(raw)) {
    if (!isPlainObject(val)) continue;
    const stub = Object.fromEntries(Object.entries(val).filter(([k]) => ALLOWED_PROVIDER_STUB_KEYS.has(k)));
    if (!providerStubWire(slug2, val) && providerStubWire(slug2, stub)) stub.base_url = "[redacted endpoint]";
    out[slug2] = stripSecrets(stub, "stub");
  }
  return out;
}
function packOptionIssues(scope, mode) {
  const issues = [];
  const invalid = (path, reason) => {
    issues.push({ severity: "error", path, code: "invalid_pack_option", message: `${path} ${reason}` });
  };
  if (scope !== void 0 && !isPlainObject(scope)) invalid("scope", "must be a mapping.");
  if (mode !== void 0 && !isPlainObject(mode)) invalid("merge_mode", "must be a mapping.");
  for (const key of Object.keys(defaultScope())) {
    if (isPlainObject(scope) && Object.hasOwn(scope, key) && typeof scope[key] !== "boolean") {
      invalid(`scope.${key}`, "must be a boolean.");
    }
    if (isPlainObject(mode) && Object.hasOwn(mode, key)) {
      const value = mode[key];
      if (typeof value !== "string" || !["patch", "replace"].includes(value.trim().toLowerCase())) {
        invalid(`merge_mode.${key}`, "must be patch or replace.");
      }
    }
  }
  return issues;
}
function routeCollectionIssues(src, scope, mode = {}) {
  const issues = [];
  const invalid = (path, reason, code = "invalid_route_collection") => {
    issues.push({ severity: "error", path, code, message: `${path} ${reason}` });
  };
  const mapping = (value, path) => {
    if (isPlainObject(value)) return value;
    invalid(path, "must be a mapping.");
    return {};
  };
  const rows = (value, path, visit) => {
    if (!Array.isArray(value)) {
      if (path === "fallback_providers") {
        invalid(path, "must be a list. Use [] to clear it in Replace mode.", "invalid_fallback_providers");
      } else invalid(path, "must be a list.");
      return;
    }
    for (const [i, row] of value.entries()) {
      if (!isPlainObject(row)) {
        invalid(`${path}[${i}]`, "must be a mapping.", path === "fallback_providers" ? "invalid_fallback_entry" : void 0);
      } else visit?.(row, `${path}[${i}]`);
    }
  };
  const chains = (route, path) => {
    for (const key of ["fallback_chain", "fallback_providers"]) {
      if (route[key] != null) rows(route[key], `${path}.${key}`);
    }
  };
  const named = (row, path) => {
    if (typeof row.name !== "string" || !row.name.trim()) invalid(`${path}.name`, "is required.");
  };
  if (scope.model && src.model !== void 0) mapping(src.model, "model");
  if (scope.fallback_providers && (mode.fallback_providers !== "patch" || Object.hasOwn(src, "fallback_providers"))) {
    rows(src.fallback_providers, "fallback_providers", chains);
  }
  if (scope.providers && (src.providers !== void 0 || mode.providers === "replace")) {
    for (const [slug2, stub] of Object.entries(mapping(src.providers, "providers"))) mapping(stub, `providers.${slug2}`);
  }
  if (scope.auxiliary && src.auxiliary !== void 0) {
    const aux = mapping(src.auxiliary, "auxiliary");
    const urls = aux.stream_only_base_urls;
    if (urls !== void 0 && (!Array.isArray(urls) || urls.some((url) => typeof url !== "string"))) {
      invalid("auxiliary.stream_only_base_urls", "must be a list of strings.", "invalid_stream_only_base_urls");
    }
    for (const [key, slot] of Object.entries(aux)) {
      if (AUX_GLOBAL_KEYS.has(key) || RETIRED_AUX_SLOTS.has(key)) continue;
      const path = `auxiliary.${key}`;
      if (!SLOT_KEY_RE.test(key)) invalid(path, "is not a valid slot.");
      chains(mapping(slot, path), path);
    }
  }
  if (scope.delegation && src.delegation !== void 0) {
    const delegation = mapping(src.delegation, "delegation");
    chains(delegation, "delegation");
    const backends = delegation.backends === void 0 ? {} : mapping(delegation.backends, "delegation.backends");
    const options = (block, path) => {
      if (block.options !== void 0) rows(block.options, `${path}.options`, chains);
    };
    if (backends.model_map !== void 0) {
      const path = "delegation.backends.model_map";
      const mm = mapping(backends.model_map, path);
      options(mm, path);
      if (mm.presets !== void 0) rows(mm.presets, `${path}.presets`, (preset, p) => {
        named(preset, p);
        options(preset, p);
      });
    }
    if (backends.profile_routes !== void 0) {
      const path = "delegation.backends.profile_routes";
      const pr = mapping(backends.profile_routes, path);
      if (pr.profiles !== void 0) rows(pr.profiles, `${path}.profiles`, named);
    }
  }
  if (scope.moa && src.moa !== void 0) {
    const moa = mapping(src.moa, "moa");
    if (moa.reference_models !== void 0) rows(moa.reference_models, "moa.reference_models");
    if (moa.presets !== void 0) {
      const presets = mapping(moa.presets, "moa.presets");
      if (!Object.keys(presets).length) invalid("moa.presets", "must contain a named preset.", "empty_moa_presets");
      for (const [name, value] of Object.entries(presets)) {
        const path = `moa.presets.${name}`;
        rows(mapping(value, path).reference_models, `${path}.reference_models`);
      }
    }
  }
  return issues;
}
function normalizePack(raw) {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {};
  const [badOption] = packOptionIssues(src.scope, src.merge_mode);
  if (badOption) throw new Error(badOption.message);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const rawScope = isPlainObject(src.scope) ? src.scope : {};
  const rawMerge = isPlainObject(src.merge_mode) ? src.merge_mode : {};
  const scope = {
    // An editor needs defaults to render every tab. They must not become
    // selected payloads when reopening a sparse CLI preset or import.
    auxiliary: rawScope.auxiliary !== false && src.auxiliary !== void 0,
    delegation: rawScope.delegation !== false && src.delegation !== void 0,
    moa: rawScope.moa !== false && src.moa !== void 0,
    model: Boolean(rawScope.model ?? false),
    fallback_providers: Boolean(rawScope.fallback_providers ?? false),
    providers: Boolean(rawScope.providers ?? false)
  };
  const pickMerge = (k, fallback) => {
    const value = rawMerge[k];
    const mode = typeof value === "string" ? value.trim().toLowerCase() : "";
    return mode === "replace" || mode === "patch" ? mode : fallback;
  };
  const merge_mode = {
    auxiliary: pickMerge("auxiliary", "patch"),
    delegation: pickMerge("delegation", "replace"),
    moa: pickMerge("moa", "replace"),
    model: pickMerge("model", "patch"),
    fallback_providers: pickMerge("fallback_providers", "replace"),
    providers: pickMerge("providers", "patch")
  };
  const [invalid] = routeCollectionIssues(src, scope, merge_mode);
  if (invalid) throw new Error(invalid.message);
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
    pack.fallback_providers = src.fallback_providers;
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
    scope: { ...defaultScope(), moa: false },
    merge_mode: defaultMergeMode(),
    auxiliary: {},
    delegation: { backend: "default", backends: { model_map: { default: "", active_preset: "", options: [], presets: [] }, profile_routes: { default: "", profiles: [] } } },
    moa: { presets: {} }
  });
}
function withFallbackScope(pack, enabled, source) {
  const next = { ...pack, scope: { ...pack.scope, fallback_providers: enabled } };
  if (enabled && !pack.scope.fallback_providers && pack.fallback_providers === void 0 && Array.isArray(source)) {
    next.fallback_providers = stripSecrets(source);
  }
  return next;
}
function capturePackFromConfig(config, opts) {
  const rawMoa = isPlainObject(config.moa) ? config.moa : {};
  const hasNamed = isPlainObject(rawMoa.presets) && Object.keys(rawMoa.presets).length > 0;
  const hasFlat = hasFlatMoa(rawMoa);
  const scope = {
    ...defaultScope(),
    ...opts.scope,
    // As in CLI capture, selecting all sections cannot create an absent preset.
    moa: (hasNamed || hasFlat) && (opts.scope?.moa ?? true)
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
    // Hermes also accepts a saved flat preset alongside an empty named map.
    moa: hasFlat && !hasNamed && isPlainObject(rawMoa.presets) ? { ...rawMoa, presets: void 0 } : config.moa,
    model: scope.model ? config.model : void 0,
    // Only a source capture knows that an absent setting means no configured fallbacks.
    fallback_providers: scope.fallback_providers ? config.fallback_providers ?? [] : void 0,
    providers: scope.providers ? config.providers ?? {} : void 0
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
function visitRoutes(pack, scope, visit) {
  const entry = (kind, route, path, active = true) => {
    if (!isPlainObject(route)) return;
    visit(kind, route, path, active);
    for (const chain of ["fallback_chain", "fallback_providers"]) {
      const fallbacks = route[chain];
      if (Array.isArray(fallbacks)) fallbacks.forEach((fb, i) => {
        if (isPlainObject(fb)) visit("fallback", fb, `${path}.${chain}[${i}]`, active);
      });
    }
  };
  if (scope.model) entry("model", pack.model, "model");
  if (scope.fallback_providers && Array.isArray(pack.fallback_providers)) {
    pack.fallback_providers.forEach((fb, i) => entry("fallback", fb, `fallback_providers[${i}]`));
  }
  if (scope.auxiliary) {
    for (const [key, slot] of Object.entries(pack.auxiliary)) {
      if (!AUX_GLOBAL_KEYS.has(key)) entry("auxiliary", slot, `auxiliary.${key}`);
    }
  }
  if (scope.delegation) {
    entry("delegation", pack.delegation, "delegation", pack.delegation.backend === "default");
    const mm = pack.delegation.backends?.model_map;
    const options = (rows, path) => {
      if (Array.isArray(rows)) rows.forEach((opt, i) => entry("option", opt, `${path}.options[${i}]`));
    };
    options(mm?.options, "delegation.backends.model_map");
    if (Array.isArray(mm?.presets)) mm.presets.forEach((p, i) => options(p.options, `delegation.backends.model_map.presets[${i}]`));
  }
  if (scope.moa) {
    for (const [name, preset] of Object.entries(pack.moa.presets ?? {})) {
      if (!isPlainObject(preset)) continue;
      const path = `moa.presets.${name}`;
      if (Array.isArray(preset.reference_models)) preset.reference_models.forEach((ref, i) => entry("moa", ref, `${path}.reference_models[${i}]`, preset.enabled !== false && ref?.enabled !== false));
      entry("moa", preset.aggregator, `${path}.aggregator`, preset.enabled !== false);
    }
  }
}
function validatePack(pack) {
  const options = packOptionIssues(pack.scope, pack.merge_mode);
  if (options.length) return options;
  const issues = routeCollectionIssues(pack, pack.scope, pack.merge_mode);
  if (issues.length) return issues;
  if (pack.scope.providers) {
    for (const [slug2, stub] of Object.entries(pack.providers ?? {})) {
      if (!isPlainObject(stub) || !providerStubWire(slug2, stub)) {
        issues.push({
          severity: "error",
          path: `providers.${slug2}`,
          code: "invalid_provider_stub",
          message: "Use one valid HTTP(S) provider endpoint without credentials, query or fragment, and a compatible API mode."
        });
      }
    }
  }
  visitRoutes(pack, pack.scope, (kind, route, path) => {
    const key = kind === "model" ? "default" : "model";
    const pair = explicitRoute(route.provider, route[key]);
    const sparse = kind === "model" || kind === "auxiliary" || kind === "delegation";
    const tuning = sparse && !(key in route) && !("provider" in route);
    const reset = (kind === "auxiliary" || kind === "delegation") && (route.provider === "auto" || route.provider === "") && !route[key];
    if (!pair && !((reset || tuning) && !route.base_url && !route.api_mode)) {
      issues.push({ severity: "error", path, code: "incomplete_route", message: `Select both provider and model for ${path}.` });
    } else if (hasForeignWire(kind, pair?.provider ?? "auto", route)) {
      issues.push({ severity: "error", path, code: "incompatible_route", message: `Reselect the model for ${path} to clear incompatible endpoint settings.` });
    }
  });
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
          if (!opt.provider.trim()) {
            issues.push({ severity: "error", path: `${p}.provider`, code: "missing_route_provider", message: `Route "${opt.name || i}" requires an explicit provider.` });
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
  if (pack.scope.fallback_providers) {
    pack.fallback_providers?.forEach((fb, idx) => {
      const fpath = `fallback_providers[${idx}]`;
      const model = String(fb.model ?? "").trim();
      const provider2 = String(fb.provider ?? "").trim();
      if (!model) {
        issues.push({
          severity: "error",
          path: `${fpath}.model`,
          code: "missing_fallback_model",
          message: `Fallback #${idx + 1} requires a model.`
        });
      }
      if (!provider2) {
        issues.push({
          severity: "error",
          path: `${fpath}.provider`,
          code: "missing_fallback_provider",
          message: `Fallback #${idx + 1} requires an explicit provider.`
        });
      }
      issues.push(...validateThinkingEffort(provider2, model, fb.reasoning_effort, `${fpath}.reasoning_effort`));
    });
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
function providerStubsForDiff(raw, patchBase) {
  const result = { ...patchBase };
  for (const [slug2, stub] of Object.entries(sanitizeProviderStubs(raw) ?? {})) {
    const wire = providerStubWire(slug2, stub);
    if (!wire) {
      result[slug2] = stub;
      continue;
    }
    const prior = patchBase?.[slug2];
    const { api, url, base_url, api_mode, transport, ...rest } = stub;
    const endpoint2 = api === void 0 && url === void 0 && base_url === void 0 ? prior?.base_url : wire.base_url;
    const moved = (endpoint2 || "") !== (prior?.base_url || "");
    const mode = !moved && api_mode === void 0 && transport === void 0 ? prior?.api_mode : wire.api_mode;
    const same = !moved && (mode || "") === (prior?.api_mode || "");
    result[slug2] = {
      ...same ? prior : {},
      ...rest,
      ...endpoint2 ? { base_url: endpoint2 } : {},
      ...mode ? { api_mode: mode } : {}
    };
  }
  return result;
}
function computeTargetPackView(pack, opts) {
  const [badOption] = packOptionIssues(pack.scope, pack.merge_mode);
  if (badOption) throw new Error(badOption.message);
  const cloned = stripSecrets(pack);
  const effectiveScope = cloned.scope;
  if (opts?.skipPlanes) {
    for (const [k, v] of Object.entries(opts.skipPlanes)) {
      if (v) effectiveScope[k] = false;
    }
  }
  if (!effectiveScope.model) delete cloned.model;
  if (!effectiveScope.fallback_providers) delete cloned.fallback_providers;
  if (!effectiveScope.providers) delete cloned.providers;
  if (opts?.keepDefaultDelegation && effectiveScope.delegation) {
    cloned.delegation.backend = "default";
  }
  if (opts && "providerRemap" in opts && isPlainObject(opts.providerRemap) && Object.keys(opts.providerRemap).length) {
    throw new Error("Provider overrides are no longer supported. Refresh to review the original model and provider.");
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
  for (const [key, value] of Object.entries(routeOverrides(s))) {
    if (value) out[key] = value;
  }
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
      const p = typeof v === "string" ? v.trim() : "";
      if (p && p.toLowerCase() !== "auto") out.provider = p;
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
    const context = plane === "providers" ? "providers" : void 0;
    const bClean = stripSecrets(before, context);
    const aClean = stripSecrets(after, context);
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
      const prior = isPlainObject(current) ? current : void 0;
      const pick = isPlainObject(incoming) ? explicitRoute(incoming.provider, incoming.model) : void 0;
      const reset = isPlainObject(incoming) && incoming.provider === "auto" && incoming.model === "";
      const bound2 = prior && (reset ? resetAuxSlotToAuto(slot, prior) : pick ? bindRoute("auxiliary", prior, pick) : prior);
      const base = bound2 && isPlainObject(incoming) ? editWire("auxiliary", bound2, incoming) : bound2;
      const next = isPlainObject(incoming) ? { ...patch ? base : {}, ...incoming } : void 0;
      if (next && !next.api_key && prior && base?.api_key && next.base_url === prior.base_url) {
        next.api_key = prior.api_key;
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
      const incoming = pack.delegation;
      const pick = explicitRoute(incoming.provider, incoming.model);
      const reset = incoming.provider === "" || incoming.provider === "auto";
      const bound2 = reset ? resetRoute("delegation", curDel) : pick ? bindRoute("delegation", curDel, pick) : curDel;
      const next = { ...editWire("delegation", bound2, incoming), ...incoming };
      const wire = { ...routeOverrides(curDel), ...routeOverrides(next) };
      for (const key of ["provider", "model", "reasoning_effort", "fallback_providers", ...Object.keys(wire)]) {
        compareSlot("delegation", `delegation.${key}`, curDel[key] || void 0, next[key] || void 0);
      }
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
    const curMoa = normalizeMoa(currentConfig.moa);
    compareSlot("moa", "moa.default_preset", curMoa.default_preset || void 0, pack.moa.default_preset || void 0);
    compareSlot("moa", "moa.active_preset", curMoa.active_preset || void 0, pack.moa.active_preset || void 0);
    compareSlot("moa", "moa.privacy_filter", curMoa.privacy_filter || void 0, pack.moa.privacy_filter || void 0);
    const curPresetsMap = curMoa.presets;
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
    const before = cleanModel(currentConfig.model);
    const pick = explicitRoute(pack.model.provider, pack.model.default);
    let next = pack.model;
    if (before && !("provider" in next) && !("default" in next)) {
      next = { ...before, ...next };
    } else if (before && pick && pack.merge_mode.model === "patch") {
      const bound2 = bindRoute("model", before, pick);
      next = { ...editWire("model", bound2, next), ...next };
    }
    compareSlot("model", "model", before, cleanModel(next));
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    compareSlot("fallback_providers", "fallback_providers", stripSecrets(currentConfig.fallback_providers), stripSecrets(pack.fallback_providers));
  }
  if (effectiveScope.providers && pack.providers) {
    const before = providerStubsForDiff(currentConfig.providers);
    const after = providerStubsForDiff(pack.providers, pack.merge_mode.providers === "patch" ? before : void 0);
    compareSlot("providers", "providers", before, after);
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
function collectPackProviderUses(pack, scope = pack.scope) {
  const providers = /* @__PURE__ */ new Map();
  visitRoutes(pack, scope, (_, route, path, active) => {
    const provider2 = typeof route.provider === "string" ? route.provider.trim() : "";
    if (active && provider2 && provider2 !== "auto" && provider2 !== "moa" && !providers.has(provider2)) {
      providers.set(provider2, path);
    }
  });
  return providers;
}
function collectPackProviders(pack, scope = pack.scope) {
  return [...collectPackProviderUses(pack, scope).keys()];
}
function yamlScalar(v) {
  if (v === null || v === void 0) return "null";
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  const s = String(v);
  if (s === "") return '""';
  if (/^[a-zA-Z_][a-zA-Z0-9_./-]*$/.test(s) && !/^(true|false|null|yes|no|on|off)$/i.test(s)) {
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
      const keyStr = yamlScalar(k);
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
        obj[k] = null;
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
  if (!isPlainObject(parsed) || typeof parsed.name !== "string" || !PACK_NAME_RE.test(parsed.name.trim()) || parsed.name.includes("..")) throw new Error("Import requires a preset with a valid name.");
  if (parsed.version !== void 0 && parsed.version !== 1) throw new Error("Pack version must be 1.");
  const pack = normalizePack(parsed);
  if (!Object.keys(pack.scope).some((key) => pack.scope[key] && Object.hasOwn(parsed, key))) {
    throw new Error("No selected section contains settings.");
  }
  return pack;
}

// src-desktop/transport.ts
import {
  catalogProviderMatches,
  host,
  randomUuid
} from "@hermes/plugin-sdk";

// src-desktop/route-safety.ts
function routes(doc, scope, strict = false) {
  const entries = /* @__PURE__ */ new Map();
  const section = (key) => !scope || scope[key] ? doc[key] : void 0;
  function list(value) {
    if (value == null) return [];
    if (Array.isArray(value) && value.every(isPlainObject)) return value;
    if (strict) throw new Error("Invalid route or fallback list. Check each model and provider.");
    return [];
  }
  function add(kind, row, ...path) {
    if (!isPlainObject(row)) {
      if (strict && row !== void 0) throw new Error(`Invalid ${kind} route.`);
      return;
    }
    const key = JSON.stringify(path);
    if (strict && entries.has(key)) throw new Error("Ambiguous named model route.");
    entries.set(key, { kind, row, name: path[path.length - 1] });
    for (const chain of ["fallback_chain", "fallback_providers"]) {
      list(row[chain]).forEach((fb, i) => add("fallback", fb, ...path, chain, String(i)));
    }
  }
  add("model", section("model"), "model");
  list(section("fallback_providers")).forEach((fb, i) => add("fallback", fb, "fallback_providers", String(i)));
  for (const plane of ["auxiliary", "providers"]) {
    const rows = section(plane);
    if (!isPlainObject(rows)) {
      if (strict && rows !== void 0) throw new Error(`Invalid ${plane} routes.`);
      continue;
    }
    for (const [key, value] of Object.entries(rows)) {
      if (plane === "auxiliary" && AUX_GLOBAL_KEYS.has(key)) continue;
      add(plane === "providers" ? "stub" : "auxiliary", value, plane, key);
    }
  }
  const delegation = section("delegation");
  add("delegation", delegation, "delegation");
  const backends = isPlainObject(delegation) ? delegation.backends : void 0;
  const mm = isPlainObject(backends) ? backends.model_map : void 0;
  if (strict && (backends !== void 0 && !isPlainObject(backends) || mm !== void 0 && !isPlainObject(mm))) {
    throw new Error("Invalid delegation route map.");
  }
  if (isPlainObject(mm)) {
    const options = (block, ...path) => list(block.options).forEach((o) => add("option", o, "delegation", ...path, "options", String(o.name ?? "").trim()));
    options(mm);
    for (const preset of list(mm.presets)) options(preset, "presets", String(preset.name ?? "").trim());
  }
  const moa = section("moa");
  if (isPlainObject(moa)) {
    const block = (row, ...path) => {
      add("moa", row.aggregator, "moa", ...path, "aggregator");
      list(row.reference_models).forEach((ref, i) => add("moa", ref, "moa", ...path, "reference_models", String(i)));
    };
    block(moa);
    if (isPlainObject(moa.presets)) for (const [key, preset] of Object.entries(moa.presets)) {
      if (isPlainObject(preset)) block(preset, "presets", key);
    }
  }
  return entries;
}
var provider = (row) => String(row.provider ?? "").trim() || "auto";
var endpoint = (value) => endpointIdentity(value) ?? String(value ?? "");
function invalidWire({ kind, row, name }) {
  if (kind !== "stub") return hasForeignWire(kind, provider(row), row);
  return !providerStubWire(name, row);
}
var urlKeys = ["api", "url", "base_url"];
var modeKeys = ["api_mode", "transport"];
function safeStubAlias(slug2, row, field) {
  return ["api", "url", "transport"].includes(field) && Boolean(providerStubWire(slug2, row));
}
function mergeStub(slug2, prior, patch) {
  const old = providerStubWire(slug2, prior), next = providerStubWire(slug2, patch);
  if (!old || !next) throw new Error("Invalid provider endpoint or transport alias.");
  const merged = { ...prior, ...patch };
  const moved = urlKeys.some((k) => k in patch) && endpoint(old.base_url) !== endpoint(next.base_url);
  const modeChanged = modeKeys.some((k) => k in patch) && old.api_mode !== next.api_mode;
  for (const key of [...urlKeys, ...modeKeys]) {
    const changed = modeKeys.includes(key) ? modeChanged : moved;
    const source = changed ? patch : prior;
    if (key in source) merged[key] = source[key];
    else delete merged[key];
  }
  return merged;
}
function fallbackKey(row) {
  return JSON.stringify([
    String(row.provider ?? "").trim(),
    String(row.model ?? "").trim(),
    String(row.base_url ?? "").trim().replace(/\/+$/, "")
  ]);
}
function mergeFallbacks(previous, incoming, mode) {
  const prior = previous ?? [];
  if (!Array.isArray(prior) || !prior.every(isPlainObject) || !incoming.every(isPlainObject)) {
    throw new Error("Invalid fallback list. Check each model and provider.");
  }
  const patch = mode === "patch";
  const result = patch ? deepClone(prior) : [];
  const positions = /* @__PURE__ */ new Map();
  const keyed = /* @__PURE__ */ new Set();
  for (const [index, row] of prior.entries()) {
    const key = fallbackKey(row);
    if (keyed.has(key) || positions.has(key) && row.api_key) throw new Error("Ambiguous fallback credential.");
    if (row.api_key) keyed.add(key);
    positions.set(key, index);
  }
  const restored = /* @__PURE__ */ new Set();
  for (const row of stripSecrets(incoming)) {
    const key = fallbackKey(row);
    const index = positions.get(key);
    const slot = patch && index !== void 0 ? index : result.length;
    if (keyed.has(key)) {
      const old = prior[slot];
      if (index !== slot || restored.has(key) || typeof old.api_key !== "string" || row.api_key && row.api_key !== old.api_key || endpoint(old.base_url) !== endpoint(row.base_url) || (old.api_mode || "") !== (row.api_mode || "")) throw new Error("Cannot move or duplicate a fallback credential.");
      row.api_key = old.api_key;
      restored.add(key);
    } else if (row.api_key === "") delete row.api_key;
    result[slot] = row;
    if (patch) positions.set(key, slot);
  }
  if (!patch && restored.size !== keyed.size) throw new Error("Cannot remove a local fallback credential.");
  return result;
}
function checkRouteInputs(pack) {
  for (const entry of routes(pack, pack.scope, true).values()) {
    const { kind, row } = entry;
    const key = kind === "model" ? "default" : "model";
    if (invalidWire(entry)) throw new Error(`Incompatible ${kind} provider, endpoint or transport. Reselect the model.`);
    if (kind === "stub") continue;
    if (["provider", key].some((k) => k in row && typeof row[k] !== "string")) throw new Error("Invalid model or provider.");
    if (explicitRoute(row.provider, row[key])) continue;
    const tuning = !(key in row) && !("provider" in row) && ["model", "auxiliary", "delegation"].includes(kind);
    const reset = (kind === "auxiliary" || kind === "delegation") && (row.provider === "auto" || row.provider === "") && !row[key];
    if (!tuning && !reset || row.base_url || row.api_mode) throw new Error(`Select both model and provider for ${kind}.`);
  }
}
function mergeRoute(kind, old, patch, replace = false) {
  const pick = explicitRoute(patch.provider, kind === "model" ? patch.default : patch.model);
  const reset = !pick && "provider" in patch && (kind === "auxiliary" || kind === "delegation");
  let base = old;
  if (replace && (pick || reset)) base = {};
  else if (reset) base = resetRoute(kind, old);
  else if (pick && provider(old) !== pick.provider) base = bindRoute(kind, old, pick);
  const next = { ...base, ...patch };
  if (reset) next.model = "";
  if ("base_url" in patch && endpoint(old.base_url) !== endpoint(patch.base_url) && !("api_mode" in patch) && old.api_mode) {
    next.api_mode = "";
  }
  if (!next.api_key && old.api_key && provider(old) === provider(next) && endpoint(old.base_url) === endpoint(next.base_url) && (old.api_mode || "") === (next.api_mode || "")) next.api_key = old.api_key;
  if (!next.api_key) delete next.api_key;
  return next;
}
function protectedConfigKey(key) {
  const id = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  return /^(key|passwd|jwt|passphrase|credentials|cookie|keyenv|apikeyenv)$|^(auth|oauth|bearer)|(?:apikey|token|password|secret|credential|authorization|auth|headers?|privatekey|agentkey|accesskey)$/.test(id) || /[_-]key$/i.test(key) || isWireAlias(key);
}
function bound(row, stub, nested = false) {
  return Object.entries(row).some(([key, value]) => {
    if (!nested && (key === "backends" || ["fallback_chain", "fallback_providers"].includes(key) && Array.isArray(value))) return false;
    if (stub && safeStubAlias(stub, row, key)) return false;
    if (protectedConfigKey(key)) return value !== "" && value !== null && !(Array.isArray(value) && !value.length) && !(isPlainObject(value) && !Object.keys(value).length);
    if (Array.isArray(value)) return value.some((item) => isPlainObject(item) && bound(item, void 0, true));
    return isPlainObject(value) && bound(value, void 0, true);
  });
}
var hasBindings = (entry) => bound(entry.row, entry.kind === "stub" ? entry.name : void 0);
var slug = (name) => name.trim().toLowerCase().replace(/^custom:/, "");
function namedProvider(entry, config) {
  if (entry.kind === "stub" || !isPlainObject(config.providers)) return;
  const id = slug(provider(entry.row));
  const names = Object.keys(config.providers).filter((name) => slug(name) === id);
  if (names.length > 1) throw new Error("Ambiguous provider stub. Resolve duplicate aliases on the target.");
  const value = names.length ? config.providers[names[0]] : void 0;
  if (isPlainObject(value)) return value;
}
function destination(entry, config) {
  const { kind, row, name } = entry;
  if (kind === "stub") {
    const wire = providerStubWire(name, row);
    return wire && JSON.stringify([name, endpoint(wire.base_url), wire.api_mode]);
  }
  const stub = namedProvider(entry, config);
  const inherited = stub && providerStubWire(provider(row), stub);
  if (stub && !inherited) return void 0;
  return JSON.stringify([
    provider(row),
    endpoint(row.base_url),
    row.api_mode || "",
    endpoint(row.base_url || inherited?.base_url),
    row.api_mode || inherited?.api_mode || ""
  ]);
}
function checkDestinations(before, after, tier, pack, preview) {
  const selected = routes(pack, pack.scope);
  const prior = routes(before);
  const proposed = routes(after);
  const observed = preview && { ...before, ...preview };
  const actual = observed && routes(observed);
  let changed = false;
  for (const key of /* @__PURE__ */ new Set([...prior.keys(), ...proposed.keys()])) {
    const a = prior.get(key), b = proposed.get(key);
    const previous = a && destination(a, before), next = b && destination(b, after);
    const entry = b ?? a;
    const model = entry.kind === "model" ? "default" : "model";
    if (b && (selected.has(key) || previous !== next || !a || a.row[model] !== b.row[model]) && (!next || invalidWire(b))) {
      throw new Error("Cannot inherit an incompatible provider endpoint or transport.");
    }
    if (a && b && previous === next) continue;
    if ((!a || !b) && provider(entry.row) === "auto" && !entry.row.base_url && !entry.row.api_mode && entry.kind !== "stub" && !hasBindings(entry)) continue;
    changed = true;
    if (actual && observed) {
      const found = actual.get(key);
      if (Boolean(found) !== Boolean(b) || b && found && (destination(found, observed) !== next || (found.row[model] || "") !== (b.row[model] || "") || invalidWire(found) || a && provider(a.row) !== provider(found.row) && hasBindings(found))) throw new Error("Target preview did not confirm a clean model and provider transition.");
    }
    const stub = b && namedProvider(b, after);
    const wire = b && stub && providerStubWire(provider(b.row), stub);
    if (b && stub && bound(stub, provider(b.row)) && (!wire || b.row.base_url && endpoint(b.row.base_url) !== wire.base_url || b.row.api_mode && b.row.api_mode !== wire.api_mode)) {
      throw new Error("Cannot redirect provider credentials via a route override.");
    }
    if (a && b && provider(a.row) !== provider(b.row)) {
      const priorStub = namedProvider(a, before);
      const oldUrl = a.row.base_url || priorStub && providerStubWire(provider(a.row), priorStub)?.base_url;
      if (oldUrl && endpoint(oldUrl) === endpoint(b.row.base_url || wire?.base_url)) {
        throw new Error("Cannot carry an endpoint to a different provider.");
      }
    }
    if (tier === "B" && (a && hasBindings(a) || b && hasBindings(b))) {
      throw new Error("Tier B cannot change provider or endpoint with credentials or redacted values.");
    }
  }
  return changed;
}
function restoreLocalBindings(server, local, raw) {
  if (server.name !== local.name || server.source_hint && local.source_hint && server.source_hint !== local.source_hint) return server;
  const original = routes(raw, server.scope);
  const cached = routes(local, local.scope);
  const incoming = routes(server, server.scope);
  let compatible = cached.size === incoming.size;
  const bindings = ["api_key", "key_env", "api_key_env"];
  for (const [path, current] of incoming) {
    const previous = cached.get(path);
    const { row, kind } = current;
    const key = kind === "model" ? "default" : "model";
    const wire = destination(current, server);
    if (!previous || previous.row[key] !== row[key] || invalidWire(previous) || invalidWire(current) || !wire || destination(previous, local) !== wire) {
      compatible = false;
      continue;
    }
    if (kind !== "stub" && !explicitRoute(row.provider, row[key])) continue;
    const reply = original.get(path);
    if (!reply) continue;
    const present = Object.fromEntries(Object.entries(reply.row).filter(([k, v]) => !(bindings.includes(k) && v === "")));
    if (bound(present, kind === "stub" ? current.name : void 0)) continue;
    for (const field of bindings) {
      const value = previous.row[field];
      const pattern = field === "api_key" ? /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/ : /^[A-Za-z_][A-Za-z0-9_]*$/;
      if (typeof value === "string" && pattern.test(value)) row[field] = value;
    }
  }
  if (compatible && !server.source_hint) server.source_hint = local.source_hint;
  return server;
}

// src-desktop/transport.ts
var MAX_CONCURRENT_PER_CONNECTION = 3;
var TARGET_GROUPS_STORAGE_KEY = "target_groups";
var ACTIVE_PACK_STORAGE_KEY = "active_pack_name";
function failedPackRpc(reply) {
  return reply.ok === false || reply.success === false || reply.error || reply.blocked || reply.timed_out || reply.timedOut || reply.timeout || reply.pending || reply.partial;
}
function packRpcUnavailable(err) {
  const failure = isPlainObject(err) ? err : {};
  if (failedPackRpc(failure)) return false;
  const msg = String(failure.message ?? err).trim();
  if (/denied|forbidden|managed|locked|unauthorized|permission|timeout|timed out|reject/i.test(`${msg} ${failure.detail ?? ""}`)) return false;
  if (failure.code != null) return String(failure.code) === "-32601";
  return msg === "-32601" || /^(?:\[?-32601\]?[: ]+)?(?:method not found|unknown method)(?:[: ]+[\w.-]+)?\.?$/i.test(msg) || /^(?:(?:gateway|websocket|connection|client|server|socket) (?:is )?)?(?:disconnected|not connected|offline|closed)[.!]?$/i.test(msg);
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
function incompleteProfile(target) {
  return new Error(`Hermes did not return the complete target config for ${target.handle}. Enable or update Fleet Model Matrix on that agent, then refresh.`);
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
  const [connections, roster, routes2] = await Promise.all([
    typeof host.connections === "function" ? host.connections().catch(() => [{ id: "local", label: "This device", kind: "local", primary: true }]) : Promise.resolve([{ id: "local", label: "This device", kind: "local", primary: true }]),
    typeof host.agents === "function" ? host.agents().catch(() => null) : Promise.resolve(null),
    typeof host.profileRoutes === "function" ? host.profileRoutes().catch(() => null) : Promise.resolve(null)
  ]);
  const connMap = new Map(connections.map((c) => [c.id, c]));
  const rosterByKey = new Map(
    (roster?.agents ?? []).map((a) => [`${a.connectionId}::${a.targetProfile || a.profile}`, a])
  );
  const sourceStatus = new Map((roster?.sources ?? []).map((s) => [s.connectionId, s]));
  let resolvedRoutes = routes2 ?? [];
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
    const profile = target.targetProfile;
    const [fullRes, mtimeRes, modelOptsRes, runtimeRes, pingRes] = await Promise.all([
      host.requestProfile(
        routeArg,
        "config.get",
        { key: "full", profile },
        fullTimeout,
        reqOpts
      ).catch(() => null),
      host.requestProfile(
        routeArg,
        "config.get",
        { key: "mtime", profile },
        1e4,
        reqOpts
      ).catch(() => null),
      quick ? null : host.requestProfile(
        // Ask the addressed profile about usable access, not the UI's short
        // list of explicitly configured picker entries. Include signed-out rows.
        routeArg,
        "model.options",
        { profile, include_unconfigured: true },
        optsTimeout,
        reqOpts
      ).catch(() => null),
      quick ? null : host.requestProfile(
        routeArg,
        "runtime.describe",
        {},
        5e3,
        reqOpts
      ).catch(() => null),
      quick ? null : host.requestProfile(routeArg, "plugin.fleet-model-matrix.ping", { profile }, 5e3, reqOpts).catch(() => null)
    ]);
    const rawConfig = isPlainObject(fullRes?.config) ? fullRes.config : {};
    let mtime = typeof mtimeRes?.mtime === "number" ? mtimeRes.mtime : 0;
    let safeConfig = stripSecrets(rawConfig);
    let tierAState = null;
    const hasPluginRpc = pingRes?.ok && pingRes.profile === target.targetProfile;
    const needsRouting = !TIER_B_PLANES.some((key) => Object.hasOwn(safeConfig, key));
    if (hasPluginRpc || needsRouting) {
      const candidate = await host.requestProfile(
        routeArg,
        "plugin.fleet-model-matrix.inspect_profile",
        { profile: target.targetProfile },
        quick ? 8e3 : 1e4,
        reqOpts
      ).catch(() => null);
      if (candidate?.ok === true && candidate.profile === target.targetProfile) {
        if (incompleteSettings(candidate, target) || !TIER_B_PLANES.some((key) => Object.hasOwn(candidate, key))) {
          throw new Error("Incomplete profile settings. Refresh before syncing.");
        }
        if (quick && candidate.routing_layer !== "user") throw incompleteProfile(target);
        tierAState = candidate;
        if (typeof candidate.mtime === "number") mtime = candidate.mtime;
        const sections = {};
        for (const key of TIER_B_PLANES) {
          if (candidate[key] !== void 0) sections[key] = candidate[key];
        }
        safeConfig = stripSecrets(sections);
      } else if (hasPluginRpc || candidate?.ok || candidate?.code === "inspect_error") {
        throw new Error("The agent did not return its routing settings. Refresh before syncing.");
      }
    }
    if (!tierAState) {
      if (fullRes) requireCompleteTierBRead(fullRes, target);
      if (!fullRes || !isPlainObject(fullRes.config)) throw incompleteProfile(target);
      if (needsRouting) {
        if (quick || !await hasFullConfigBackend(target)) throw incompleteProfile(target);
      }
      if (typeof safeConfig.model === "string") safeConfig.model = { default: safeConfig.model };
    }
    const rows = modelOptsRes && !incompleteSettings(modelOptsRes, target) && Array.isArray(modelOptsRes.providers) ? modelOptsRes.providers.filter((p) => typeof p?.slug === "string" && p.slug) : [];
    const catalogProviders = rows.map((p) => ({
      slug: p.slug,
      name: p.name,
      aliases: p.aliases,
      configured: p.authenticated ?? p.configured,
      auth_type: p.auth_type
    }));
    const authenticatedProviders = catalogProviders.filter((p) => p.configured === true).map((p) => p.slug);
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
      providerCatalogUnavailable: !quick && !catalogProviders.length,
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
async function listManagedPlugins(route) {
  const res = await host.requestProfile(
    resolveRouteArg(route),
    "plugins.manage",
    { action: "list" },
    12e3
  );
  if (!isPlainObject(res) || failedPackRpc(res) || res.code || res.ok !== void 0 && res.ok !== true || res.profile !== void 0 && res.profile !== route.targetProfile || !Array.isArray(res.plugins) || !res.plugins.every((p) => isPlainObject(p) && typeof p.name === "string" && p.name.trim())) {
    throw new Error("Could not confirm installed plugins. Refresh agents before applying.");
  }
  return res.plugins;
}
async function fetchAgentPluginInventory(route) {
  const routeArg = resolveRouteArg(route);
  try {
    return await listManagedPlugins(route);
  } catch (err) {
    if (!packRpcUnavailable(err)) return [];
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
var SUBSCRIPTION_PLUGIN = "claude-subscription-directsdk-experimental";
function modelPluginName(provider2) {
  return provider2 === "google-ai-ultra" || provider2 === "gemini" ? "google" : provider2;
}
function modelPluginCatalog(name) {
  return name === SUBSCRIPTION_PLUGIN ? "claude-subscription-directsdk" : name;
}
function namespacedModelKey(key, name) {
  return key === `model-providers/${name}` || key === `model-provider/${name}` || key === `model_provider/${name}`;
}
function matchesModelPlugin(row, name) {
  if (row.name !== name || !/^[a-z0-9][a-z0-9._-]*$/.test(name)) return false;
  const modelKind = row.kind === "model_provider" || row.kind === "model-provider";
  if (row.kind !== void 0 && !modelKind) return false;
  return namespacedModelKey(row.key, name) || row.key === name && (name === "google" || name === SUBSCRIPTION_PLUGIN || modelKind);
}
function detectRequiredPluginsForPack(pack, effectiveScope, sourcePlugins = []) {
  const found = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const row of sourcePlugins) {
    if (!row.name || row.key && row.key !== row.name || matchesModelPlugin(row, row.name)) continue;
    byName.set(row.name, row);
  }
  const addSpec = (name, reason, row, providers) => {
    if (!name || found.has(name) && !providers) return;
    found.set(name, {
      name,
      key: row?.key,
      ...providers && { providers },
      catalogName: providers ? modelPluginCatalog(name) : row?.catalog_name || name,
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
    const sortedPlugins = [...byName.values()].sort((a, b) => b.name.length - a.name.length);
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
  const groups = /* @__PURE__ */ new Map();
  for (const id of collectPackProviders(pack, effectiveScope)) {
    const name = modelPluginName(id);
    const ids = groups.get(name) ?? [];
    ids.push(id);
    groups.set(name, ids);
  }
  for (const [name, ids] of groups) {
    const rows = sourcePlugins.filter((row) => matchesModelPlugin(row, name));
    if (rows.length === 1 && (rows[0].status === "enabled" || rows[0].status === "active")) {
      addSpec(name, `Provider (${ids.join(", ")})`, rows[0], ids);
    }
  }
  return [...found.values()];
}
async function verifyModelRegistrations(route, required) {
  const failure = new Error("Could not confirm model provider registration on this profile. Update Matrix and check Hermes Market before applying.");
  let reply;
  try {
    reply = await host.requestProfile(
      resolveRouteArg(route),
      "plugin.fleet-model-matrix.ping",
      { profile: route.targetProfile, live_requirements: deepClone(required) },
      12e3,
      { spawnPriority: "foreground" }
    );
  } catch {
    throw failure;
  }
  if (!isPlainObject(reply)) throw failure;
  const { live_requirements: rows, ...identity } = reply;
  if (!settingsMatch(identity, { ok: true, plugin: "fleet-model-matrix", profile: route.targetProfile }) || !Array.isArray(rows) || rows.length !== required.length) throw failure;
  const pending = new Map(required.map((req) => [req.name, req]));
  for (const row of rows) {
    if (!isPlainObject(row) || typeof row.name !== "string") throw failure;
    const req = pending.get(row.name);
    const { providers, ...evidence } = row;
    if (!req || !settingsMatch(evidence, { name: req.name, key: req.key, enabled: true, commands: 0, error: "" }) || !Array.isArray(providers) || providers.length !== req.providers.length || !req.providers.every((id) => providers.includes(id))) throw failure;
    pending.delete(row.name);
  }
}
async function ensureRequiredPluginsOnTarget(route, required) {
  if (required.length === 0) return [];
  const routeArg = resolveRouteArg(route);
  const destPlugins = await listManagedPlugins(route).catch(() => {
    throw new Error("Could not confirm installed plugins. Refresh agents before applying.");
  });
  const activated = [];
  const registrations = [];
  const ambiguous = new Error("Could not identify the required plugin. Check Hermes Market before applying.");
  const plan = required.map((req) => {
    const catalogName = req.providers ? modelPluginCatalog(req.name) : req.catalogName || req.name;
    const identities = /* @__PURE__ */ new Set([req.name]);
    if (req.providers) identities.add(catalogName);
    const candidates = destPlugins.filter((p) => identities.has(p.name) || p.key && (p.key === req.key || identities.has(p.key)) || p.catalog_name && identities.has(p.catalog_name) || req.providers && namespacedModelKey(p.key, req.name));
    const existing = candidates[0];
    if (candidates.length > 1) throw ambiguous;
    if (req.providers) {
      const key = existing ? existing.key : req.key;
      if (!key || key !== req.name && !namespacedModelKey(key, req.name)) throw ambiguous;
      if (existing && (!matchesModelPlugin(existing, req.name) || !["enabled", "active", "disabled"].includes(existing.status ?? ""))) throw ambiguous;
      if (!req.providers.length || req.providers.some((id) => modelPluginName(id) !== req.name) || new Set(req.providers).size !== req.providers.length) throw ambiguous;
      registrations.push({ name: req.name, key, providers: req.providers });
    } else if (existing && (existing.key || existing.name) !== (req.key || req.name)) {
      throw ambiguous;
    }
    return { req, existing, catalogName };
  });
  for (const { req, existing, catalogName } of plan) {
    if (existing && (existing.status === "enabled" || existing.status === "active")) {
      continue;
    }
    const action = existing ? "toggle" : "install";
    const res = await host.requestProfile(
      routeArg,
      "plugins.manage",
      existing ? { action, key: existing.key || existing.name, enable: true } : { action, enable: true, catalog_name: catalogName },
      existing ? 2e4 : 6e4,
      { spawnPriority: "foreground" }
    ).catch(() => null);
    if (res?.ok !== true || failedPackRpc(res) || res.code || res.enabled !== void 0 && res.enabled !== true || res.restart_required !== void 0 && res.restart_required !== false || res.profile !== void 0 && res.profile !== route.targetProfile) {
      throw new Error("Check " + req.name + " in Hermes Market, then refresh agents before applying.");
    }
    activated.push(req.name);
  }
  if (registrations.length) await verifyModelRegistrations(route, registrations);
  return activated;
}
function targetView(inspection, pack, decision) {
  const { target, tier, mtime } = inspection;
  const route = target.route;
  if (!inspection.ok || tier !== "A" && tier !== "B" || !Number.isFinite(mtime) || mtime < 0 || !route?.targetProfile || route.targetProfile !== target.targetProfile || target.key !== `${route.connectionId}::${route.targetProfile}` || target.connectionId !== void 0 && target.connectionId !== route.connectionId) {
    throw new Error("Invalid target route or revision. Refresh the selected profile.");
  }
  const view = computeTargetPackView(pack, decision);
  for (const key of TIER_B_PLANES) view.effectiveScope[key] = view.effectiveScope[key] === true;
  view.pack.scope = view.effectiveScope;
  checkRouteInputs(view.pack);
  return view;
}
function bindingKey(key) {
  return protectedConfigKey(key) || /(?:secretkey|credentials|(?:key|token|secret|credential|password)env)$/.test(
    key.toLowerCase().replace(/[^a-z0-9]/g, "")
  );
}
function withoutProviderBindings(pack) {
  const clean = stripSecrets(pack);
  const stubs = new Set(Object.values(clean.providers ?? {}));
  return JSON.parse(JSON.stringify(clean, function(key, value) {
    if (this === clean.providers || this === clean.auxiliary || this === clean.moa?.presets) return value;
    if (stubs.has(this) && ["api", "url", "transport"].includes(key)) return value;
    if (/headers$/i.test(key) && isPlainObject(value)) {
      const safe = Object.entries(value).filter(([name, v]) => !/auth|key|token|secret|cookie|bearer|credential|password/i.test(name) && !hasProtectedConfig(v));
      return safe.length ? Object.fromEntries(safe) : void 0;
    }
    return bindingKey(key) ? void 0 : value;
  }));
}
function rpcPack(pack) {
  const payload = withoutProviderBindings(pack);
  for (const plane of TIER_B_PLANES) if (!pack.scope[plane]) delete payload[plane];
  return payload;
}
function evaluateTargetPreflight(inspection, pack, allTargetsOnMachine, decision, opts) {
  if (!inspection.ok) {
    return inspection.preflightIssues;
  }
  const issues = [...inspection.preflightIssues];
  let view;
  let validation;
  try {
    view = targetView(inspection, pack, decision);
    validation = validatePack(view.pack);
  } catch (err) {
    return [...issues, {
      severity: "error",
      code: "thinking_bounds",
      message: err instanceof Error ? err.message : "Invalid model route."
    }];
  }
  const { pack: effectivePack, effectiveScope } = view;
  const autoEnable = opts?.autoEnablePlugins === true;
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
  const usedProviders = collectPackProviderUses(effectivePack, effectiveScope);
  if (inspection.catalogProviders.length > 0 || inspection.providerCatalogUnavailable) {
    for (const [providerId, path] of usedProviders) {
      const matches = inspection.catalogProviders.filter((cp) => catalogProviderMatches(cp, providerId));
      const match = matches.length === 1 ? matches[0] : void 0;
      if (match?.configured !== true) {
        issues.push({
          severity: "warning",
          code: "missing_credentials",
          provider: providerId,
          canLinkAccess: linkCandidate(inspection, providerId),
          message: match?.auth_type && match.auth_type !== "api_key" ? `${path} uses "${providerId}". Sign in on ${inspection.target.handle} to use that provider.` : match ? `${path} uses "${providerId}". Set up this provider on ${inspection.target.handle} before using it.` : `${path} uses "${providerId}". Hermes could not confirm access on ${inspection.target.handle}.`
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
  for (const vIssue of validation) {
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
function packOwner() {
  const focused = host.state?.focusedSessionOwner?.get?.();
  if (focused && typeof focused.connectionId === "string" && focused.connectionId && typeof focused.profile === "string" && focused.profile) {
    return { connectionId: focused.connectionId, profile: focused.profile };
  }
  const connectionId = host.state?.connectionId?.get() ?? "local";
  const profile = host.state?.profile?.get() ?? "default";
  return { connectionId, profile };
}
function currentPackOwnerKey() {
  const owner = packOwner();
  return `${owner.connectionId}::${owner.profile}`;
}
function isActiveGatewayOwner(owner) {
  const connectionId = host.state?.connectionId?.get() ?? "local";
  const profile = host.state?.profile?.get() ?? "default";
  return owner.connectionId === connectionId && owner.profile === profile;
}
async function resolveOwnerPackRoute(owner) {
  try {
    const routes2 = typeof host.profileRoutes === "function" ? await host.profileRoutes() : [];
    return Array.isArray(routes2) ? routes2.find((r) => r.connectionId === owner.connectionId && r.targetProfile === owner.profile) ?? null : null;
  } catch {
    return null;
  }
}
async function requestOwnerPackRpc(owner, method, params) {
  const payload = { ...params, profile: owner.profile };
  const route = await resolveOwnerPackRoute(owner);
  if (route && typeof host.requestProfile === "function") {
    const reply = await host.requestProfile(resolveRouteArg(route), method, payload, 8e3);
    return { reply, available: true };
  }
  if (isActiveGatewayOwner(owner) && typeof host.request === "function") {
    const reply = await host.request(method, payload, 8e3);
    return { reply, available: true };
  }
  return { reply: null, available: false };
}
function validPackName(name) {
  return typeof name === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(name) && !name.includes("..");
}
async function packFiles() {
  const owner = packOwner();
  const activeGateway = isActiveGatewayOwner(owner);
  const check = () => {
    if (!settingsMatch(owner, packOwner())) throw new Error("Active connection or profile changed. Refresh presets.");
  };
  const legacy = activeGateway && owner.connectionId === "local" && owner.profile === "default";
  let prefix = "";
  if (!legacy) {
    const bytes = new TextEncoder().encode(JSON.stringify(owner));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    prefix = `v2-${Array.from(hash.subarray(0, 20), (b) => b.toString(16).padStart(2, "0")).join("")}--`;
  }
  check();
  return {
    owner,
    activeGateway,
    check,
    legacy,
    index: legacy ? PACKS_INDEX_FILE : `${prefix}packs-index.json`,
    file(name) {
      if (!validPackName(name)) throw new Error("Invalid preset name.");
      if (legacy && name !== "index") return `packs/${name}.json`;
      return `${prefix}pack--${name}.json`;
    },
    trusted(reply) {
      if (!isPlainObject(reply) || reply.ok !== true && reply.ok !== void 0 || reply.code || failedPackRpc(reply)) {
        return false;
      }
      const profiles = [reply.profile, reply.targetProfile, reply.target_profile].filter((v) => v != null);
      if (profiles.length === 0 || !profiles.every((v) => v === owner.profile)) return false;
      const conns = [reply.connectionId, reply.connection_id].filter((v) => v != null);
      return conns.every((v) => v === owner.connectionId);
    }
  };
}
function revision(pack) {
  const stamp = pack.updated_at;
  if (typeof stamp !== "string" || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?$/.test(stamp)) return -Infinity;
  const ms = Date.parse(stamp);
  const fraction = stamp.match(/\.(\d+)/)?.[1] ?? "";
  return Number.isFinite(ms) ? ms * 1e3 + Number(fraction.padEnd(6, "0").slice(3, 6)) : -Infinity;
}
async function packMirrors(ctx, paths, path) {
  paths.check();
  const native = await readJsonFile(ctx, path, null);
  paths.check();
  return [native, ctx.storage.get(`files_fallback:${path}`, null)];
}
function namedPack(value, name) {
  return isPlainObject(value) && value.name === name;
}
async function localPack(ctx, paths, name) {
  const [native, cached] = await packMirrors(ctx, paths, paths.file(name));
  const file = namedPack(native, name) ? native : void 0;
  if (namedPack(cached, name)) return file && revision(file) > revision(cached) ? file : cached;
  if (file && isPlainObject(cached) && typeof cached.deletedThrough === "string" && revision(file) <= revision({ updated_at: cached.deletedThrough })) return;
  return file;
}
function optionalLocalPack(raw) {
  try {
    return normalizePack(raw);
  } catch {
    return null;
  }
}
async function localPackIndex(ctx, paths) {
  const index = /* @__PURE__ */ new Map();
  const invalid = /* @__PURE__ */ new Set();
  for (const mirror of await packMirrors(ctx, paths, paths.index)) {
    if (!isPlainObject(mirror)) continue;
    for (const raw of Object.values(mirror)) {
      const item = normalizePackSummary(raw);
      if (item && validPackName(item.name)) index.set(item.name, item);
    }
  }
  for (const [name, prior] of index) {
    const raw = await localPack(ctx, paths, name);
    if (!raw) {
      index.delete(name);
      continue;
    }
    const pack = optionalLocalPack(raw);
    if (!pack) invalid.add(name);
    const summary = pack ? summarizePack(pack) : prior;
    index.set(name, { ...summary, updated_at: typeof raw.updated_at === "string" ? raw.updated_at : "" });
  }
  paths.check();
  return { index, invalid };
}
async function listStoredPacks(ctx) {
  const paths = await packFiles();
  const { index: merged, invalid } = await localPackIndex(ctx, paths);
  paths.check();
  try {
    const { reply: res, available } = await requestOwnerPackRpc(paths.owner, "plugin.fleet-model-matrix.list_packs", {});
    if (available && paths.trusted(res) && Array.isArray(res.packs)) {
      for (const raw of res.packs) {
        const item = normalizePackSummary(raw);
        if (!item || !validPackName(item.name)) continue;
        const current = merged.get(item.name);
        if (!current || revision(item) >= revision(current)) {
          merged.set(item.name, item);
          invalid.delete(item.name);
        }
      }
    }
  } catch {
  }
  paths.check();
  for (const name of invalid) merged.delete(name);
  return [...merged.values()].sort((a, b) => revision(b) - revision(a));
}
async function loadStoredPack(ctx, name) {
  const paths = await packFiles();
  const local = await localPack(ctx, paths, name);
  paths.check();
  let res;
  let available = false;
  try {
    const out = await requestOwnerPackRpc(paths.owner, "plugin.fleet-model-matrix.get_pack", { name });
    res = out.reply;
    available = out.available;
  } catch (err) {
    paths.check();
    if (paths.legacy && paths.activeGateway && typeof ctx.rest === "function" && packRpcUnavailable(err)) {
      try {
        res = await ctx.rest(`/packs/${encodeURIComponent(name)}`);
        available = true;
      } catch {
      }
    }
  }
  if (!available && paths.legacy && paths.activeGateway && typeof ctx.rest === "function") {
    try {
      res = await ctx.rest(`/packs/${encodeURIComponent(name)}`);
      available = true;
    } catch {
    }
  }
  paths.check();
  const remote = available && paths.trusted(res) && namedPack(res.pack, name) ? res.pack : null;
  if (!remote || local && revision(local) > revision(remote)) return local ? normalizePack(local) : null;
  const server = normalizePack(remote);
  if (!local || remote.created_at && local.created_at && remote.created_at !== local.created_at) return server;
  const overlay = optionalLocalPack(local);
  return overlay ? restoreLocalBindings(server, overlay, remote) : server;
}
async function mutateStoredPack(paths, method, params) {
  paths.check();
  let reply;
  let available = false;
  try {
    const out = await requestOwnerPackRpc(paths.owner, `plugin.fleet-model-matrix.${method}`, params);
    reply = out.reply;
    available = out.available;
  } catch (err) {
    paths.check();
    if (!packRpcUnavailable(err)) throw err;
    return;
  }
  if (!available) return;
  paths.check();
  if (!paths.trusted(reply) || reply.ok !== true) {
    throw new Error(isPlainObject(reply) && typeof reply.detail === "string" ? reply.detail : "Preset change was not confirmed.");
  }
  return reply;
}
async function saveStoredPack(ctx, pack) {
  const paths = await packFiles();
  const file = paths.file(pack.name);
  checkRouteInputs(pack);
  const clean = normalizePack({ ...pack, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
  checkRouteInputs(clean);
  const invalid = validatePack(clean).find((issue) => issue.severity === "error");
  if (invalid || clean.name !== pack.name) throw new Error(invalid?.message || "Invalid preset name.");
  const reply = await mutateStoredPack(paths, "save_pack", { pack: withoutProviderBindings(clean), overwrite: true });
  let saved = clean;
  if (reply) {
    if (!namedPack(reply.pack, clean.name) || !Number.isFinite(revision(reply.pack))) {
      throw new Error("Preset save did not return a matching revision.");
    }
    checkRouteInputs(reply.pack);
    const canonical = normalizePack(reply.pack);
    checkRouteInputs(canonical);
    saved = restoreLocalBindings(canonical, clean, reply.pack);
  }
  const { index } = await localPackIndex(ctx, paths);
  paths.check();
  await writeJsonFile(ctx, file, saved);
  paths.check();
  index.set(saved.name, summarizePack(saved));
  await writeJsonFile(ctx, paths.index, Object.fromEntries(index));
  paths.check();
  return saved;
}
async function deleteStoredPack(ctx, name) {
  const paths = await packFiles();
  const file = paths.file(name);
  const reply = await mutateStoredPack(paths, "delete_pack", { name });
  if (reply && typeof reply.deleted !== "boolean") throw new Error("Preset deletion was not confirmed.");
  const { index } = await localPackIndex(ctx, paths);
  const prior = index.get(name) ?? await localPack(ctx, paths, name);
  paths.check();
  index.delete(name);
  await writeJsonFile(ctx, paths.index, Object.fromEntries(index));
  paths.check();
  let removed = !ctx.files;
  try {
    if (typeof ctx.files?.trash === "function") removed = (await ctx.files.trash("data", toFlatDataFilename(file))).ok;
    else if (typeof ctx.files?.delete === "function") {
      await ctx.files.delete("data", file);
      removed = true;
    }
  } catch {
  }
  paths.check();
  const key = `files_fallback:${file}`;
  if (removed) ctx.storage.remove(key);
  else if (prior) ctx.storage.set(key, { deletedThrough: prior.updated_at ?? "" });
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
function activePackKey() {
  const owner = packOwner();
  return owner.connectionId === "local" && owner.profile === "default" ? ACTIVE_PACK_STORAGE_KEY : `${ACTIVE_PACK_STORAGE_KEY}:${JSON.stringify(owner)}`;
}
function setStoredActivePackName(ctx, name) {
  ctx.storage.set(activePackKey(), name);
}
function delegationRows(value, field) {
  const rows = /* @__PURE__ */ new Map();
  if (value === void 0) return rows;
  if (!Array.isArray(value)) throw new Error(`Expected a list of delegation ${field}.`);
  for (const row of value) {
    if (!isPlainObject(row) || typeof row.name !== "string" || !row.name.trim() || rows.has(row.name.trim())) {
      throw new Error(`Delegation ${field} require unique, nonempty names.`);
    }
    rows.set(row.name.trim(), row);
  }
  return rows;
}
function mergeDelegationRows(field, current, incoming, patch) {
  const existing = delegationRows(current, field);
  const result = patch ? new Map(existing) : /* @__PURE__ */ new Map();
  for (const [name, row] of delegationRows(incoming, field)) {
    const old = existing.get(name);
    if (field === "options") {
      const option = mergeRoute("option", old ?? {}, row, !patch);
      if (old && Array.isArray(row.fallback_providers)) {
        option.fallback_providers = mergeFallbacks(old.fallback_providers, row.fallback_providers, "replace");
      }
      result.set(name, option);
    } else if (field === "presets") {
      result.set(name, { ...row, options: mergeDelegationRows("options", old?.options, row.options, false) });
    } else {
      result.set(name, patch ? { ...old, ...row } : row);
    }
  }
  return [...result.values()];
}
function buildSectionCommands(pack, effectiveScope, rawBefore) {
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
      nextAux[slotKey] = mergeRoute("auxiliary", existingSlot ?? {}, slotVal, pack.merge_mode.auxiliary === "replace");
    }
    commands.push({ key: "auxiliary", value: nextAux, force: true });
  }
  if (effectiveScope.delegation) {
    const curDel = isPlainObject(rawBefore.delegation) ? deepClone(rawBefore.delegation) : {};
    const { backends, ...fields } = deepClone(pack.delegation);
    const nextDel = mergeRoute("delegation", curDel, fields);
    if (nextDel.provider === "auto") nextDel.provider = "";
    const curBackends = isPlainObject(curDel.backends) ? curDel.backends : {};
    const patch = pack.merge_mode.delegation === "patch";
    const templates = patch ? normalizeDelegation({}).backends : void 0;
    const mm = backends?.model_map;
    if (isPlainObject(mm) && !settingsMatch(mm, templates?.model_map)) {
      const prior = isPlainObject(curBackends.model_map) ? curBackends.model_map : {};
      const next = { ...prior, ...mm };
      for (const field of ["options", "presets"]) {
        if (!patch || field in mm) next[field] = mergeDelegationRows(field, prior[field], mm[field], patch);
      }
      for (const field of ["default", "active_preset"]) {
        if (!patch || field in mm) next[field] = String(mm[field] ?? "").trim();
      }
      curBackends.model_map = next;
    }
    const routes2 = backends?.profile_routes;
    if (isPlainObject(routes2) && !settingsMatch(routes2, templates?.profile_routes)) {
      const prior = isPlainObject(curBackends.profile_routes) ? curBackends.profile_routes : {};
      const next = patch ? { ...prior } : { ...routes2 };
      if ("profiles" in routes2) next.profiles = mergeDelegationRows("profiles", prior.profiles, routes2.profiles, patch);
      if (patch && "default" in routes2) next.default = String(routes2.default ?? "").trim();
      curBackends.profile_routes = next;
    }
    if (Object.keys(curBackends).length) nextDel.backends = curBackends;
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
    const nextM = mergeRoute("model", curM, deepClone(pack.model), pack.merge_mode.model === "replace");
    commands.push({ key: "model", value: nextM, force: true });
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    const nextFb = mergeFallbacks(rawBefore.fallback_providers, pack.fallback_providers, pack.merge_mode.fallback_providers);
    commands.push({ key: "fallback_providers", value: nextFb, force: true });
  }
  if (effectiveScope.providers && pack.providers) {
    const curP = isPlainObject(rawBefore.providers) ? deepClone(rawBefore.providers) : {};
    const cleanStubs = sanitizeProviderStubs(pack.providers) ?? {};
    const nextP = pack.merge_mode.providers === "replace" ? {} : curP;
    for (const [slug2, stub] of Object.entries(cleanStubs)) {
      const ex = isPlainObject(curP[slug2]) ? curP[slug2] : void 0;
      nextP[slug2] = pack.merge_mode.providers === "patch" && ex ? mergeStub(slug2, ex, stub) : deepClone(stub);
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
function tierBSettings(source) {
  let changed = false;
  function route(row) {
    if (!isPlainObject(row)) return row;
    const headers = row.headers;
    const emptyHeaders = isPlainObject(headers) && Object.getPrototypeOf(headers) === Object.prototype && Reflect.ownKeys(headers).length === 0;
    if (row.api_key !== "" && !emptyHeaders) return row;
    const copy = { ...row };
    if (row.api_key === "") delete copy.api_key;
    if (emptyHeaders) delete copy.headers;
    changed = true;
    return copy;
  }
  const next = { ...source };
  if (isPlainObject(source.model)) next.model = route(source.model);
  if (isPlainObject(source.auxiliary)) {
    next.auxiliary = Object.fromEntries(Object.entries(source.auxiliary).map(([slot, row]) => [slot, AUX_GLOBAL_KEYS.has(slot) ? row : route(row)]));
  }
  if (Array.isArray(source.fallback_providers)) next.fallback_providers = source.fallback_providers.map(route);
  return changed ? next : source;
}
function hasProtectedConfig(value, path = "") {
  if (Array.isArray(value)) return value.some((item) => hasProtectedConfig(item));
  if (isPlainObject(value)) {
    const stub = /^providers\.([^.]+)$/.exec(path)?.[1];
    return Object.entries(value).some(([key, child]) => {
      if (stub && safeStubAlias(stub, value, key)) return hasProtectedConfig(child);
      return bindingKey(key) || hasProtectedConfig(child, path === "providers" ? `providers.${key}` : "");
    });
  }
  return typeof value === "string" && /\*{3}|\[redacted|⟨redacted|\$\{|^[^\s]{4}\.\.\.[^\s]{4}$|:\/\/[^/\s]+@|[?&](?:[^=&]*key|[^=&]*token|[^=&]*secret|password)=/i.test(value);
}
function validTierBPath(key) {
  const [plane, ...parts] = key.split(".");
  return TIER_B_PLANES.includes(plane) && parts.every((part) => SAFE_CONFIG_SEGMENT.test(part) && !bindingKey(part) && !["__proto__", "constructor", "prototype"].includes(part));
}
function planTierBChanges(key, before, after) {
  if (settingsMatch(before, after)) return [];
  const leaf = key.split(".").at(-1) ?? "";
  if (bindingKey(leaf) && (before === "" || before == null) && (after === "" || after == null)) return [];
  if (validTierBPath(key) && !hasProtectedConfig(before, key) && !hasProtectedConfig(after, key)) {
    return [{ key, before, after }];
  }
  if (validTierBPath(key) && isPlainObject(before) && isPlainObject(after) && settingsMatch(before.provider, after.provider) && settingsMatch(before.base_url, after.base_url) && settingsMatch(before.api_mode, after.api_mode)) {
    const keys = /* @__PURE__ */ new Set([...Object.keys(before), ...Object.keys(after)]);
    if ([...keys].every((part) => SAFE_CONFIG_SEGMENT.test(part))) {
      return [...keys].flatMap((part) => planTierBChanges(`${key}.${part}`, before[part], after[part]));
    }
  }
  throw new Error(`Tier B cannot safely change ${key} because it contains credentials or redacted values.`);
}
function tierBValueAt(config, key) {
  let value = tierBSettings(config);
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
function incompleteSettings(res, target) {
  return failedPackRpc(res) || res.truncated || res.redacted || res.masked || res.hidden || res.projection || res.projected || res.complete === false || res.profile !== void 0 && res.profile !== target.targetProfile;
}
function requireCompleteTierBRead(res, target) {
  if (incompleteSettings(res, target)) {
    throw incompleteProfile(target);
  }
}
async function hasFullConfigBackend(target) {
  const res = await host.requestProfile(
    resolveRouteArg(target.route),
    "config.get",
    { key: "provider", profile: target.targetProfile },
    15e3,
    TIER_B_FOREGROUND
  ).catch(() => null);
  return res && !incompleteSettings(res, target) && typeof res.provider === "string";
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
  requireCompleteTierBRead(res, target);
  if (checkProjection && !TIER_B_PLANES.some((plane) => Object.hasOwn(config, plane)) && !await hasFullConfigBackend(target)) throw incompleteProfile(target);
  if (await readTierBRevision(target) !== mtime) throw new Error("Target config changed during readback. Refresh and retry.");
  return { config, mtime };
}
function tierBCliArgs(route, key, value) {
  if (!validTierBPath(key) || hasProtectedConfig(value, key)) throw new Error(`Unsafe Tier-B config path ${key}.`);
  const prefix = ["-p", route.targetProfile, "config"];
  if (value === void 0) return [...prefix, "unset", key];
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  return [...prefix, "set", "--force", ...serialized.startsWith("-") ? ["--"] : [], key, serialized];
}
function checkTierBRecoveryContext(config, changes, context = []) {
  const incomplete = new Error("Tier B requires a complete target config read.");
  const object = (value) => {
    if (!isPlainObject(value)) throw incomplete;
    return value;
  };
  function routes2(value) {
    if (!Array.isArray(value)) throw incomplete;
    for (const item of value) route(item);
  }
  function route(value) {
    const row = object(value);
    for (const key of ["provider", "base_url", "api_mode"]) {
      if (key in row && (typeof row[key] !== "string" || hasProtectedConfig(row[key]))) throw incomplete;
    }
    if ("api_key" in row && typeof row.api_key !== "string" || "headers" in row && !isPlainObject(row.headers) || Object.keys(row).some((key) => bindingKey(key) && !protectedConfigKey(key))) throw incomplete;
    if (row.fallback_chain != null) routes2(row.fallback_chain);
    if (row.fallback_providers != null) routes2(row.fallback_providers);
    return row;
  }
  if (context.some((plane) => !Object.hasOwn(config, plane))) throw incomplete;
  if ("providers" in config) {
    for (const stub of Object.values(object(config.providers))) route(stub);
  }
  if (!changes.some((change) => change.key.split(".")[0] === "providers")) return;
  if ("model" in config) route(config.model);
  if ("fallback_providers" in config) routes2(config.fallback_providers);
  if ("auxiliary" in config) {
    for (const [name, slot] of Object.entries(object(config.auxiliary))) if (!AUX_GLOBAL_KEYS.has(name)) route(slot);
  }
  if ("delegation" in config) {
    const { backends } = route(config.delegation);
    const map = backends === void 0 ? void 0 : object(backends).model_map;
    if (map !== void 0) {
      const mm = object(map);
      for (const group of [mm, ...delegationRows(mm.presets, "presets").values()]) {
        for (const option of delegationRows(group.options, "options").values()) route(option);
      }
    }
  }
  if ("moa" in config) {
    const moa = object(config.moa);
    const presets = moa.presets === void 0 ? [] : Object.values(object(moa.presets)).map(object);
    for (const block of [moa, ...presets]) {
      if ("aggregator" in block) route(block.aggregator);
      if ("reference_models" in block) routes2(block.reference_models);
    }
  }
}
function tierBRestoreStep(config, change) {
  const { key, before, after } = change;
  const current = tierBValueAt(config, key);
  if (settingsMatch(current, before)) return config;
  if (!settingsMatch(current, after) || !tierBAddressIsUnambiguous(config, key)) {
    throw new Error(`Cannot restore ${key} because it changed after the snapshot.`);
  }
  const next = { ...config };
  const parts = key.split(".");
  const leaf = parts.pop();
  let parent = next;
  for (const part of parts) {
    const child = parent[part];
    if (!isPlainObject(child)) throw new Error("Ambiguous Tier B config path.");
    const copy = { ...child };
    parent[part] = copy;
    parent = copy;
  }
  if (before === void 0) delete parent[leaf];
  else parent[leaf] = before;
  return next;
}
function tierBRoutesMatch(actual, expected) {
  const live = tierBSettings(actual);
  return TIER_B_PLANES.every((plane) => settingsMatch(live[plane], expected[plane]));
}
async function applyTierBChanges(target, changes, state, direction, onWrite) {
  const recovery = direction === "rollback" && normalizePack({ scope: { auxiliary: false, delegation: false, moa: false } });
  let projected = tierBSettings(state.config);
  const commands = changes.map((change) => {
    const before = direction === "push" ? change.before : change.after;
    const after = direction === "push" ? change.after : change.before;
    const argv = tierBCliArgs(target.route, change.key, after);
    if (recovery) {
      const next = tierBRestoreStep(projected, change);
      if (next !== projected) checkDestinations(projected, next, "B", recovery);
      projected = next;
    }
    return { key: change.key, before, after, argv, expected: recovery && projected };
  });
  for (const command of commands) {
    const plane = command.key.split(".")[0];
    const fresh = await readTierBState(target, true);
    if (fresh.mtime !== state.mtime || (recovery ? !tierBRoutesMatch(fresh.config, tierBSettings(state.config)) : !settingsMatch(fresh.config[plane], state.config[plane]))) {
      throw new Error(`Target config changed before writing ${command.key}.`);
    }
    state = fresh;
    const current = tierBValueAt(state.config, command.key);
    if (settingsMatch(current, command.after)) continue;
    if (!settingsMatch(current, command.before) || !tierBAddressIsUnambiguous(state.config, command.key)) {
      throw new Error(`Target config changed before writing ${command.key}.`);
    }
    let result;
    onWrite?.();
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
    if (!settingsMatch(tierBValueAt(state.config, command.key), command.after) || command.expected && !tierBRoutesMatch(state.config, command.expected)) {
      throw new Error(`Readback verification failed for ${command.key}.`);
    }
  }
  if (commands.some((c) => !settingsMatch(tierBValueAt(state.config, c.key), c.after))) {
    throw new Error(`Config changed before ${direction} verification.`);
  }
  return state;
}
function planTarget(pack, before, tier) {
  if (tier === "B") {
    before = tierBSettings(before);
    pack = tierBSettings(pack);
  }
  const commands = buildSectionCommands(pack, pack.scope, before);
  const sections = Object.fromEntries(commands.map(({ key, value }) => [key, value]));
  const after = { ...before, ...sections };
  const moved = checkDestinations(before, after, tier, pack);
  const changes = tier === "B" ? commands.flatMap(({ key, value }) => planTierBChanges(key, before[key], value)) : [];
  for (const change of changes) {
    if (!tierBAddressIsUnambiguous(before, change.key)) throw new Error("Ambiguous Tier B config path.");
  }
  const resolved = { ...pack, ...sections };
  if (tier === "B" && pack.scope.delegation) resolved.delegation = normalizeDelegation(after.delegation);
  return { moved, changes, before, after, resolved };
}
function reviewedSettingsChanged(inspection, config, scope) {
  return TIER_B_PLANES.some((plane) => {
    const dependency = inspection.tier === "B" && (scope.providers || plane === "providers");
    if (!scope[plane] && !dependency) return false;
    const context = plane === "providers" ? "providers" : void 0;
    return !settingsMatch(stripSecrets(config[plane], context), stripSecrets(inspection.rawConfig[plane], context));
  });
}
async function previewTargetChanges(inspection, pack, decision) {
  const { pack: proposed, effectiveScope } = targetView(inspection, pack, decision);
  if (!Object.values(effectiveScope).some(Boolean)) return [];
  const invalid = validatePack(proposed).find((issue) => issue.severity === "error");
  if (invalid) throw new Error(invalid.message);
  const plan = planTarget(proposed, inspection.rawConfig, inspection.tier);
  if (inspection.tier === "B") {
    if (plan.before !== inspection.rawConfig) {
      const live = await readTierBState(inspection.target, true);
      if (live.mtime !== inspection.mtime || reviewedSettingsChanged(inspection, live.config, effectiveScope)) {
        throw new Error("Target config changed since inspection. Refresh and retry.");
      }
      planTarget(proposed, live.config, "B");
    }
    const diff = buildStructuralDiff(stripSecrets(plan.before), stripSecrets(plan.resolved), effectiveScope);
    return [...diff.changed, ...diff.added, ...diff.removed];
  }
  const release = await retainRouteSocket(inspection.target.route, { spawnPriority: "foreground" });
  try {
    return await previewTierA(inspection, proposed, plan);
  } finally {
    release();
  }
}
async function requireRouteGuard(target) {
  const scope = { auxiliary: false, delegation: false, moa: false, model: true, providers: false, fallback_providers: false };
  const probe = await host.requestProfile(resolveRouteArg(target.route), "plugin.fleet-model-matrix.preview_pack", {
    profile: target.targetProfile,
    scope,
    pack: { name: "route-guard-check", version: 1, scope, model: { default: "" } }
  }, 15e3, TIER_B_FOREGROUND);
  if (probe?.ok !== false || probe.code !== "routing_credential_conflict" || !probe.issues?.some((issue) => issue.severity === "error" && issue.code === "invalid_route_binding" && issue.path === "model.provider")) {
    throw new Error("Update Fleet Model Matrix on this target before switching provider or endpoint. Route guards not confirmed.");
  }
}
async function previewTierA(inspection, proposed, plan) {
  const { target } = inspection;
  if (plan.moved) await requireRouteGuard(target);
  const result = await host.requestProfile(resolveRouteArg(target.route), "plugin.fleet-model-matrix.preview_pack", {
    profile: target.targetProfile,
    pack: rpcPack(proposed),
    scope: proposed.scope,
    merge_mode: proposed.merge_mode
  }, 15e3, TIER_B_FOREGROUND);
  if (result?.ok !== true || !result.diff) {
    throw new Error(result?.detail || result?.managed_error || result?.issues?.[0]?.message || "Could not preview changes. Refresh the agent and try again.");
  }
  if (!Number.isFinite(result.mtime) || result.mtime !== inspection.mtime) {
    throw new Error("Settings changed since the last scan. Refresh agents before applying.");
  }
  if (plan.moved) {
    if (!isPlainObject(result.preview_after)) throw new Error("Missing provider route preview. Update the target.");
    checkDestinations(inspection.rawConfig, plan.after, "A", proposed, result.preview_after);
  }
  const rows = [];
  for (const kind of ["changed", "added", "removed"]) {
    for (const row of result.diff[kind]) {
      const context = row.section === "providers" ? "stub" : void 0;
      rows.push({
        plane: row.section,
        path: row.path,
        kind,
        before: stripSecrets(row.before, context),
        after: stripSecrets(row.after, context)
      });
    }
  }
  if (rows.length !== result.diff.total_changes) throw new Error("Incomplete change preview. Refresh agents.");
  return rows;
}
function tierAWriteFailure(reply, fallback) {
  const snapshotId = typeof reply?.snapshot_id === "string" ? reply.snapshot_id.trim() : "";
  if (!snapshotId && reply?.code !== "readback_mismatch") return { message: reply?.detail || fallback };
  return {
    snapshotId: snapshotId || void 0,
    writeVerified: reply?.write_verified === true,
    message: [
      reply?.detail,
      reply?.write_verified ? "Refresh and compare before retrying." : "Settings may have changed. Refresh and compare before retrying.",
      snapshotId && `Recovery snapshot ${snapshotId}`
    ].filter(Boolean).join(" ")
  };
}
function recoveryNotice(owner, target, outcome) {
  if (!owner || outcome.status !== "error" || !outcome.snapshotId || target.key !== outcome.targetKey) return null;
  return {
    key: JSON.stringify([owner, target.connectionId, target.targetProfile, outcome.snapshotId]),
    owner,
    targetKey: target.key,
    connectionId: target.connectionId,
    profile: target.targetProfile,
    handle: target.handle,
    machine: target.connectionLabel || target.connectionId,
    snapshotId: outcome.snapshotId,
    writeVerified: outcome.writeVerified === true
  };
}
function linkCandidate(info, id) {
  const rows = info.catalogProviders.filter((p) => catalogProviderMatches(p, id));
  if (rows.length !== 1 || rows[0].configured !== false) return false;
  if (!rows[0].auth_type || rows[0].auth_type === "api_key") return true;
  const auth = info.rawConfig?.auth;
  return !!auth && typeof auth === "object" && auth.inherit_default_logins === false;
}
function validAccessMechanism(value) {
  return value === "env" || value === "vault" || value === "inherit";
}
function missingProviders(info, pack, choice) {
  const view = computeTargetPackView(pack, choice);
  return collectPackProviders(view.pack, view.effectiveScope).filter((id) => linkCandidate(info, id));
}
function accessTarget(info) {
  const t = info.target;
  return info.ok && info.tier === "A" && t.route?.connectionId === t.connectionId && t.route.targetProfile === t.targetProfile && t.key === `${t.connectionId}::${t.targetProfile}` && Number.isFinite(info.mtime) && info.mtime > 0;
}
async function accessRpc(info, plan, action, expected) {
  const target = info.target;
  const result = await host.requestProfile(
    resolveRouteArg(target.route),
    "plugin.fleet-model-matrix.provider_access",
    {
      action,
      profile: target.targetProfile,
      source: plan.source,
      providers: [...plan.providers],
      source_mtime: plan.sourceMtime,
      expected_mtime: expected,
      ...action === "link" ? { mechanism: plan.mechanism } : {}
    },
    action === "link" ? 45e3 : 15e3,
    TIER_B_FOREGROUND
  ).catch(() => null);
  const mechanism = result?.mechanism;
  if (!validAccessMechanism(mechanism) || plan.mechanism && mechanism !== plan.mechanism || !result || result.ok !== true || result.profile !== target.targetProfile || result.source !== plan.source || result.action !== action || incompleteSettings(result, target) || typeof result.mtime !== "number" || !Number.isFinite(result.mtime) || result.mtime <= 0 || action === "preview" && result.mtime !== expected || JSON.stringify(result.providers) !== JSON.stringify(plan.providers)) {
    throw new Error(action === "preview" ? `Cannot copy access for ${plan.providers.join(", ")} to ${target.handle}. Make sure the source profile has a local API key or shared 1Password reference on this machine, or turn off access copying to sync models only.` : `Could not verify provider access on ${target.handle}. Refresh before retrying.`);
  }
  return { mtime: result.mtime, mechanism };
}
async function previewProviderAccess(enabled, source, info, pack, decision) {
  if (!enabled || !decision.selected) return;
  const providers = missingProviders(info, pack, decision);
  if (!providers.length) return;
  if (!source?.ok || !accessTarget(info) || source.target.key === info.target.key || source.target.connectionId !== info.target.connectionId || source.target.route?.connectionId !== info.target.connectionId || source.target.route.targetProfile !== source.target.targetProfile || source.target.key !== `${source.target.connectionId}::${source.target.targetProfile}` || !Number.isFinite(source.mtime) || source.mtime <= 0) {
    throw new Error("Load a different live source on this machine and enable the updated Matrix plugin on the destination.");
  }
  const plan = {
    source: source.target.targetProfile,
    sourceMtime: source.mtime,
    targetKey: info.target.key,
    targetMtime: info.mtime,
    providers
  };
  const { mechanism } = await accessRpc(info, plan, "preview", info.mtime);
  return { ...plan, mechanism };
}
function checkAccessPlan(plan, info, pack, decision) {
  if (!validAccessMechanism(plan.mechanism) || !decision.selected || !accessTarget(info) || info.target.key !== plan.targetKey || info.mtime !== plan.targetMtime || info.target.targetProfile === plan.source || !plan.providers.length || JSON.stringify(missingProviders(info, pack, decision)) !== JSON.stringify(plan.providers)) {
    throw new Error("The reviewed provider list or destination changed. Refresh and review again.");
  }
}
async function applyProviderAccess(plan, info, pack, decision, expected) {
  checkAccessPlan(plan, info, pack, decision);
  if (!Number.isFinite(expected) || expected <= 0) throw new Error("Missing revision for provider access.");
  return (await accessRpc(info, plan, "link", expected)).mtime;
}
async function verifyAccess(target, plan) {
  const reply = await host.requestProfile(
    resolveRouteArg(target.route),
    "model.options",
    { profile: target.targetProfile, include_unconfigured: true },
    15e3,
    TIER_B_FOREGROUND
  ).catch(() => null);
  if (!reply || incompleteSettings(reply, target) || !Array.isArray(reply.providers) || !plan.providers.every((id) => {
    const rows = reply.providers.filter((p) => p?.slug === id);
    return rows.length === 1 && rows[0].authenticated === true;
  })) throw new Error("Provider access was not verified. Reload the agent and check access before retrying.");
}
async function pushPackToTarget(ctx, inspection, pack, decision, opts) {
  const target = inspection.target;
  if (!decision.selected) {
    return { targetKey: target.key, handle: target.handle, status: "skipped", message: "Not selected" };
  }
  if (!inspection.ok) {
    return { targetKey: target.key, handle: target.handle, status: "error", message: inspection.error || "Target offline" };
  }
  const blocker = evaluateTargetPreflight(
    inspection,
    pack,
    inspection.availableProfilesOnMachine,
    decision,
    opts
  ).find((issue) => issue.severity === "error");
  if (blocker) {
    return { targetKey: target.key, handle: target.handle, status: "error", tier: inspection.tier, message: blocker.message };
  }
  const { pack: targetPack, effectiveScope } = targetView(inspection, pack, decision);
  const enabledPlanes = TIER_B_PLANES.filter((p) => effectiveScope[p]);
  if (enabledPlanes.length === 0) {
    return { targetKey: target.key, handle: target.handle, status: "skipped", message: "All planes skipped for this target" };
  }
  const routeArg = resolveRouteArg(target.route);
  const release = await retainRouteSocket(target.route, { spawnPriority: "foreground" });
  try {
    if (inspection.tier === "B" && !tierBRouteMatches(target)) throw new Error("Tier-B route does not match the selected target.");
    let live = inspection.tier === "B" ? await readTierBState(target, true) : { config: inspection.rawConfig, mtime: inspection.mtime };
    const drifted = () => reviewedSettingsChanged(inspection, live.config, effectiveScope);
    if (live.mtime !== inspection.mtime || drifted()) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: "conflict",
        tier: inspection.tier,
        message: "Target config changed since preview. Refresh and retry."
      };
    }
    let plan = planTarget(targetPack, live.config, inspection.tier);
    const access = decision.accessPlan;
    if (access) {
      checkAccessPlan(access, inspection, pack, decision);
      await accessRpc(inspection, access, "preview", inspection.mtime);
    }
    const reviewed = inspection.tier === "A" && (plan.moved || access) ? await previewTierA(inspection, targetPack, plan) : void 0;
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
          (plane) => !Object.hasOwn(refreshed, plane) || !settingsMatch(stripSecrets(refreshed[plane], plane === "providers" ? "providers" : void 0), inspection.rawConfig[plane]) || Array.isArray(refreshed.locked_sections) && refreshed.locked_sections.includes(plane)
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
        if (plan.moved) await previewTierA({ ...inspection, mtime: expectedMtime }, targetPack, plan);
      } else {
        live = await readTierBState(target, true);
        if (drifted()) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: "conflict",
            tier: "B",
            message: "Settings changed during plugin activation. Refresh agents."
          };
        }
        plan = planTarget(targetPack, live.config, "B");
      }
    }
    const syncedMsg = enabledPlugins.length > 0 ? `Synced (enabled ${enabledPlugins.join(", ")})` : "Synced";
    if (access && reviewed?.length === 0) {
      const newMtime = await applyProviderAccess(access, inspection, pack, decision, expectedMtime);
      await verifyAccess(target, access);
      return {
        targetKey: target.key,
        handle: target.handle,
        tier: "A",
        status: "verified",
        verified: true,
        newMtime,
        enabledPlugins,
        verifiedChanges: 0,
        message: `Hermes reports authenticated: ${access.providers.join(", ")}.`
      };
    }
    if (inspection.tier === "A") {
      try {
        const atomicAccess = access && validAccessMechanism(access.mechanism) ? access : void 0;
        const write = {
          pack: rpcPack(targetPack),
          merge_mode: targetPack.merge_mode,
          scope: effectiveScope,
          snapshot_label: `Pre-push: ${targetPack.title || targetPack.name}`
        };
        const res = await host.requestProfile(
          routeArg,
          atomicAccess ? "plugin.fleet-model-matrix.provider_access" : "plugin.fleet-model-matrix.apply_pack",
          {
            profile: target.targetProfile,
            expected_mtime: expectedMtime,
            ...atomicAccess ? {
              action: "apply",
              mechanism: atomicAccess.mechanism,
              source: atomicAccess.source,
              source_mtime: atomicAccess.sourceMtime,
              providers: [...atomicAccess.providers],
              write
            } : { ...write, dry_run: false }
          },
          45e3,
          { spawnPriority: "foreground" }
        );
        if (res?.ok && res.verified === true) {
          let newMtime = res.new_mtime;
          if (access) {
            try {
              if (atomicAccess) {
                if (res.access_verified !== true) throw new Error("Access copy not verified");
              } else {
                newMtime = await applyProviderAccess(access, inspection, pack, decision, newMtime ?? 0);
              }
              await verifyAccess(target, access);
            } catch {
              return {
                targetKey: target.key,
                handle: target.handle,
                tier: "A",
                status: "error",
                snapshotId: res.snapshot_id,
                enabledPlugins,
                newMtime,
                writeVerified: true,
                message: "Model settings saved. Provider access was not verified. Refresh before retrying."
              };
            }
          }
          return {
            targetKey: target.key,
            handle: target.handle,
            status: "verified",
            tier: "A",
            verified: true,
            snapshotId: res.snapshot_id,
            newMtime,
            verifiedChanges: res.verified_diff?.total_changes ?? 0,
            enabledPlugins,
            message: access ? `${syncedMsg}. Hermes reports authenticated: ${access.providers.join(", ")}.` : syncedMsg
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
          ...tierAWriteFailure(res, "The agent did not verify the write. Refresh and compare before retrying.")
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
    const { changes, resolved } = plan;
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
      tier_b_changes: changes,
      tier_b_context: TIER_B_PLANES.filter((plane) => (effectiveScope.providers || plane === "providers") && Object.hasOwn(live.config, plane))
    };
    await saveClientSnapshot(ctx, snap);
    try {
      const after = await applyTierBChanges(target, changes, live, "push");
      const remainingDiff = buildStructuralDiff(tierBSettings(after.config), resolved, effectiveScope);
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
      return { ok: false, ...tierAWriteFailure(res, "Target backend did not verify the rollback.") };
    }
    const changes = snapshot.tier_b_changes;
    if (!Array.isArray(changes) || changes.length === 0 || changes.some(
      (change) => !change || typeof change.key !== "string" || !validTierBPath(change.key) || hasProtectedConfig(change.before, change.key) || hasProtectedConfig(change.after, change.key) || settingsMatch(change.before, change.after)
    )) {
      return { ok: false, message: "This Tier-B snapshot lacks safe before-and-after values for rollback." };
    }
    const state = await readTierBState(target, true);
    checkTierBRecoveryContext(state.config, changes, snapshot.tier_b_context);
    await applyTierBChanges(target, [...changes].reverse(), state, "rollback", () => {
      restoreStarted = true;
    });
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
  provider: provider2,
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
  const isAuto = !explicitRoute(provider2, model);
  const canReset = allowAuto && (model || provider2 && provider2 !== "auto");
  const closeMenu = useCallback(() => setOpen(false), []);
  const thinkingIssues = useMemo(() => {
    if (isAuto) return [];
    return validateThinkingEffort(provider2, model, normEffort, "reasoning_effort");
  }, [isAuto, model, normEffort, provider2]);
  const controller = useMemo(() => {
    const commit = (row, options = {}, token) => {
      if (disabled || token !== void 0 && token !== pickSeq.current) return;
      const route = explicitRoute(row?.provider, row?.model);
      if (!route) return;
      if (token === void 0) pickSeq.current += 1;
      const tier = options.serviceTier ?? (options.fast === void 0 ? void 0 : options.fast ? "fast" : "normal");
      onChange({
        ...route,
        reasoning_effort: clampThinkingEffort(route.provider, route.model, options.effort ?? normEffort),
        ...allowSpeed && tier !== void 0 ? { service_tier: tier } : {}
      });
    };
    const ctrl = {
      allowSpeed,
      beginSelect: () => {
        pickSeq.current += 1;
        return pickSeq.current;
      },
      current: {
        provider: isAuto ? "" : provider2,
        model: isAuto ? "" : model,
        effort: normEffort,
        fast: serviceTier === "fast" || serviceTier === "ultrafast",
        serviceTier: serviceTier || void 0
      },
      presetFor: (p, m) => p === provider2 && m === model ? {
        effort: normEffort || void 0,
        fast: serviceTier === "fast" || serviceTier === "ultrafast",
        serviceTier: serviceTier || void 0
      } : {},
      select: (model2, provider3, token) => commit({ provider: provider3, model: model2 }, {}, token),
      applyPreset: (preset, row, token) => commit(row, preset, token),
      setOptions: (patch, row) => {
        const currentOnly = row?.isActive && !row.provider && !row.model;
        commit(currentOnly ? { provider: provider2, model } : row, patch);
      }
    };
    return ctrl;
  }, [allowSpeed, disabled, isAuto, model, normEffort, onChange, provider2, serviceTier]);
  return /* @__PURE__ */ jsxs("div", { className: "fmm-picker-row flex min-w-0 max-w-full items-center gap-1.5", children: [
    /* @__PURE__ */ jsxs(DropdownMenu, { onOpenChange: setOpen, open, children: [
      /* @__PURE__ */ jsx(DropdownMenuTrigger, { asChild: true, children: /* @__PURE__ */ jsxs(
        "button",
        {
          "aria-label": label || "Select model",
          className: "fmm-slot-trigger",
          title: isAuto ? void 0 : `${provider2} / ${model}`,
          "data-auto": isAuto ? "true" : "false",
          disabled,
          type: "button",
          children: [
            /* @__PURE__ */ jsx(Codicon, { name: isAuto ? "sparkle" : "symbol-class", size: "0.85rem" }),
            isAuto ? /* @__PURE__ */ jsx("span", { children: "Auto (inherit primary)" }) : /* @__PURE__ */ jsxs("span", { className: "fmm-mono fmm-mono-truncate", children: [
              provider2,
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
    canReset && onResetAuto ? /* @__PURE__ */ jsx(Tip, { label: "Reset to Auto (preserves timeout & operational flags)", children: /* @__PURE__ */ jsx(
      Button,
      {
        "aria-label": "Reset to Auto",
        disabled,
        onClick: () => {
          pickSeq.current += 1;
          onResetAuto();
        },
        size: "icon-xs",
        type: "button",
        variant: "ghost",
        children: /* @__PURE__ */ jsx(Codicon, { name: "discard", size: "0.8rem" })
      }
    ) }) : null,
    thinkingIssues.length > 0 ? /* @__PURE__ */ jsx(Tip, { label: thinkingIssues[0].message, children: /* @__PURE__ */ jsxs(
      Button,
      {
        onClick: () => controller.setOptions({ effort: normEffort }, { provider: provider2, model, isActive: true }),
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
  const pickSlot = (key, slot, picked) => {
    const next = bindRoute("auxiliary", slot, picked);
    if (key === "moa_reference" || key === "moa_aggregator") delete next.reasoning_effort;
    return next;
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
      next[key] = pickSlot(key, cur, bulkPick);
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
                onChange: (picked) => updateSlot(slotKey, pickSlot(slotKey, slot, picked)),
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
              onChange: (e) => updateSlot(slotKey, editWire("auxiliary", slot, { base_url: e.target.value })),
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
              onValueChange: (val) => updateSlot(slotKey, editWire("auxiliary", slot, { api_mode: val === "__default__" ? "" : val })),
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
          onChange: setBulkPick,
          ownerConnectionId,
          profile,
          provider: bulkPick.provider,
          reasoningEffort: bulkPick.reasoning_effort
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
  const updateRoute = (idx, route) => {
    const nextOpts = [...modelMap.options];
    const prevName = nextOpts[idx].name;
    nextOpts[idx] = route;
    let nextDefault = modelMap.default;
    if (route.name && prevName === modelMap.default) {
      nextDefault = route.name;
    }
    updateModelMap({ ...modelMap, options: nextOpts, default: nextDefault, active_preset: "" });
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
              onChange: (picked) => onChange(bindRoute("delegation", delegation, picked)),
              onResetAuto: () => onChange(resetRoute("delegation", delegation)),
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
                    onChange: (e) => updateRoute(idx, { ...opt, name: e.target.value }),
                    placeholder: "Route name (e.g. Terra)",
                    value: opt.name
                  }
                ),
                /* @__PURE__ */ jsx3(
                  Input2,
                  {
                    className: "h-7 text-xs",
                    disabled,
                    onChange: (e) => updateRoute(idx, { ...opt, description: e.target.value }),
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
                  onChange: (picked) => updateRoute(idx, bindRoute("option", opt, picked)),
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
                    onValueChange: (v) => updateRoute(idx, { ...opt, service_tier: v === "none" ? "" : v }),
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
                    disabled: disabled || opt.provider !== "openai-codex",
                    onClick: () => updateRoute(idx, { ...opt, daybreak: !opt.daybreak }),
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
  const activeName = presetNames.includes(selectedName) ? selectedName : moa.default_preset && presetNames.includes(moa.default_preset) ? moa.default_preset : presetNames[0] ?? "default";
  const currentPreset = moa.presets[activeName] ?? defaultMoaPreset();
  const updatePreset = (patch) => {
    const nextPresets = deepClone(moa.presets);
    nextPresets[activeName] = { ...currentPreset, ...patch };
    onChange({ ...moa, default_preset: moa.default_preset || activeName, presets: nextPresets });
  };
  const createPreset = () => {
    const clean = newPresetName.trim();
    if (!clean || clean in moa.presets) return;
    const nextPresets = deepClone(moa.presets);
    nextPresets[clean] = deepClone(currentPreset);
    onChange({ ...moa, default_preset: moa.default_preset || clean, presets: nextPresets });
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
      { provider: "", model: "", reasoning_effort: "", enabled: true }
    ];
    updatePreset({ reference_models: nextRefs });
  };
  const updateAdvisor = (idx, route) => {
    const nextRefs = [...currentPreset.reference_models];
    nextRefs[idx] = route;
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
                onCheckedChange: (checked) => updateAdvisor(idx, { ...ref, enabled: checked })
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
                onChange: (picked) => updateAdvisor(idx, bindRoute("moa", ref, picked)),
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
              onChange: (picked) => updatePreset({ aggregator: bindRoute("moa", currentPreset.aggregator, picked) }),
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
var STUB_ALIASES = { base_url: ["api", "url", "base_url"], api_mode: ["api_mode", "transport"] };
function stubAliases(stub, field) {
  const keys = STUB_ALIASES[field];
  const active = keys.filter((key) => stub[key] !== void 0 && stub[key] !== "");
  return active.length ? active : [keys.find((key) => Object.hasOwn(stub, key)) ?? field];
}
function editStubWire(slug2, stub, field, value) {
  const next = { ...stub };
  for (const key of stubAliases(stub, field)) next[key] = value;
  const before = providerStubWire(slug2, stub);
  const after = providerStubWire(slug2, next);
  if (before && after && before.base_url === after.base_url && before.api_mode === after.api_mode) return next;
  return Object.fromEntries(Object.entries(next).filter(([key]) => isWireAlias(key) || ["base_url", "api_mode", "models", "discover_models", "name", "default_model"].includes(key)));
}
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
  const updateFallbackAt = (idx, route) => {
    const next = [...effectiveFallbacks];
    next[idx] = route;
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
  const updateProviderStub = (slug2, field, value) => {
    const stub = effectiveProviders[slug2];
    const next = field === "key_env" ? { ...stub, key_env: value } : editStubWire(slug2, stub, field, value);
    onUpdateProviders({ ...effectiveProviders, [slug2]: next });
  };
  const removeProviderStub = (slug2) => {
    const next = deepClone(effectiveProviders);
    delete next[slug2];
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
  const providerEntries = Object.entries(effectiveProviders).map(([slug2, stub]) => {
    const url = stub[stubAliases(stub, "base_url")[0]];
    const mode = stub[stubAliases(stub, "api_mode")[0]];
    return {
      slug: slug2,
      stub,
      url: typeof url === "string" ? url : "",
      mode: mode === void 0 || mode === "" ? "__default__" : safeStubMode(mode) ? mode : "__invalid__"
    };
  });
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
              onChange: (picked) => onUpdateModel(bindRoute("model", effectiveModel, picked)),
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
                onChange: (picked) => updateFallbackAt(idx, bindRoute("fallback", fb, picked)),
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
              onChange: (e) => updateFallbackAt(idx, editWire("fallback", fb, { base_url: e.target.value })),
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
        providerEntries.length === 0 ? /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx5("div", { className: "text-xs text-muted-foreground", children: "No custom provider endpoint stubs configured. Secrets and raw API keys are never stored or synced \u2014 only endpoint URLs, API mode, and env var names." }) }) : providerEntries.map(({ slug: slug2, stub, url, mode }) => /* @__PURE__ */ jsx5("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsxs5("div", { className: "w-full space-y-2", children: [
          /* @__PURE__ */ jsxs5("div", { className: "flex items-center justify-between gap-2", children: [
            /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx5("span", { className: "fmm-mono text-xs font-medium", children: slug2 }),
              stub.key_env ? /* @__PURE__ */ jsxs5(Badge5, { size: "xs", variant: "outline", children: [
                "env: ",
                stub.key_env
              ] }) : null
            ] }),
            /* @__PURE__ */ jsx5(
              Button5,
              {
                "aria-label": `Remove provider stub ${slug2}`,
                onClick: () => removeProviderStub(slug2),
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
                onChange: (e) => updateProviderStub(slug2, "base_url", e.target.value),
                placeholder: "Base URL (e.g. https://.../v1)",
                value: url
              }
            ),
            /* @__PURE__ */ jsx5(
              Input4,
              {
                className: "fmm-mono h-7 text-xs",
                onChange: (e) => updateProviderStub(slug2, "key_env", e.target.value),
                placeholder: "API key env var (e.g. MY_API_KEY)",
                value: stub.key_env || ""
              }
            ),
            /* @__PURE__ */ jsxs5(
              Select4,
              {
                onValueChange: (v) => updateProviderStub(slug2, "api_mode", v === "__default__" ? "" : v),
                value: mode,
                children: [
                  /* @__PURE__ */ jsx5(SelectTrigger4, { className: "h-7 text-xs", size: "sm", children: /* @__PURE__ */ jsx5(SelectValue4, { placeholder: "API mode" }) }),
                  /* @__PURE__ */ jsxs5(SelectContent4, { children: [
                    !API_MODE_OPTIONS.some((opt) => opt.value === mode) && /* @__PURE__ */ jsx5(SelectItem4, { disabled: mode === "__invalid__", value: mode, children: mode === "__invalid__" ? "Invalid API mode" : mode }),
                    API_MODE_OPTIONS.map((opt) => /* @__PURE__ */ jsx5(SelectItem4, { value: opt.value, children: opt.label }, opt.value))
                  ] })
                ]
              }
            )
          ] })
        ] }) }, slug2)),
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
import { Fragment as Fragment3, jsx as jsx6, jsxs as jsxs6 } from "react/jsx-runtime";
function defaultDecision(selected) {
  return {
    selected,
    skipPlanes: {},
    keepDefaultDelegation: false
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
  if (!preview.changes.length && preview.accessPlan) return null;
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
  recoveryOwner,
  inspections,
  loadingFleet = false,
  sourceAgentKey,
  sourceInspection,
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
  const [run, setRun] = useState6();
  const outcomes = run && run.owner === recoveryOwner ? run.outcomes : {};
  const [notices, setNotices] = useState6({});
  useEffect(() => {
    if (!open) return;
    setCopyMainModel(Boolean(pack.scope.model));
    setCopyFallbacks(Boolean(pack.scope.fallback_providers));
  }, [open, pack.scope.model, pack.scope.fallback_providers]);
  const effectivePushPack = useMemo3(() => {
    if (!simpleMode) return pack;
    const next = withFallbackScope(pack, copyFallbacks, sourceFallbacks);
    next.scope.model = copyMainModel;
    if (copyMainModel) {
      next.model = pack.model ?? (sourceMainModel ? stripSecrets(sourceMainModel) : void 0);
    }
    return next;
  }, [simpleMode, copyMainModel, copyFallbacks, pack, sourceMainModel, sourceFallbacks]);
  const effectiveAutoEnable = autoEnablePlugins;
  const requiredPlugins = useMemo3(
    () => detectRequiredPluginsForPack(effectivePushPack, effectivePushPack.scope, sourcePlugins),
    [effectivePushPack, sourcePlugins]
  );
  useEffect(() => {
    setRun(void 0);
    if (open) {
      setAutoEnablePlugins(false);
      setDecisions({});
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
  const review = useMemo3(
    () => ({ selection, pack: effectivePushPack, decisions, sourceInspection, open }),
    [selection, effectivePushPack, decisions, sourceInspection, open]
  );
  const [approved, setApproved] = useState6();
  const canLink = !!sourceInspection?.ok && selection.some((i) => i.target.key !== sourceInspection.target.key && preflightMap.get(i.target.key)?.some((issue) => issue.canLinkAccess));
  const copyAccess = canLink && approved === review;
  const request = useMemo3(() => ({ ...review, copyAccess }), [review, copyAccess]);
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
          const changes = await previewTargetChanges(inspection, request.pack, request.decisions[key]);
          const needsAccess = request.copyAccess && key !== request.sourceInspection?.target.key;
          const accessPlan = await previewProviderAccess(
            needsAccess,
            request.sourceInspection,
            inspection,
            request.pack,
            request.decisions[key]
          );
          preview = { changes, accessPlan };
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
  const changed = selection.filter((i) => previews[i.target.key]?.changes.length || previews[i.target.key]?.accessPlan);
  const canApply = !running && ready && changed.length > 0;
  const missingAccess = selection.some((i) => preflightMap.get(i.target.key)?.some((issue) => issue.code === "missing_credentials" && !previews[i.target.key]?.accessPlan?.providers.includes(issue.provider ?? "")));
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
    const toApply = Object.fromEntries(changed.map((i) => [i.target.key, {
      ...decisions[i.target.key],
      accessPlan: previews[i.target.key]?.accessPlan
    }]));
    setRunning(true);
    setRun(void 0);
    try {
      const results = await pushPackToFleet(
        ctx,
        inspections,
        effectivePushPack,
        toApply,
        (outcome) => {
          setRun((prev) => ({
            owner: recoveryOwner,
            outcomes: { ...prev?.outcomes, [outcome.targetKey]: outcome }
          }));
          if (outcome.status !== "error" || !outcome.snapshotId) return;
          const destination2 = changed.find((i) => i.target.key === outcome.targetKey)?.target;
          const notice = destination2 && recoveryNotice(recoveryOwner, destination2, outcome);
          if (notice) setNotices((prev) => ({ ...prev, [notice.key]: notice }));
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
      setApproved(void 0);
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
      requiredPlugins.length > 0 || sourceInspection?.ok ? /* @__PURE__ */ jsxs6("div", { className: "fmm-flat-group mb-4", children: [
        requiredPlugins.length > 0 ? /* @__PURE__ */ jsx6("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx6("div", { className: "w-full", children: /* @__PURE__ */ jsx6(
          ToggleRow4,
          {
            checked: autoEnablePlugins,
            description: `Allow Hermes to install or enable ${requiredPlugins.map((p) => p.name).join(", ")} on selected agents. Restoring model settings will leave plugins installed.`,
            disabled: running,
            label: "Install and enable required plugins for this push",
            onChange: setAutoEnablePlugins
          }
        ) }) }) : null,
        sourceInspection?.ok ? /* @__PURE__ */ jsx6("div", { className: "fmm-flat-row", children: /* @__PURE__ */ jsx6("div", { className: "w-full", children: /* @__PURE__ */ jsx6(
          ToggleRow4,
          {
            checked: copyAccess,
            label: "Copy missing provider access for this push",
            description: "Copy missing API keys, shared 1Password links, or default login inheritance from this machine. Existing keys stay in place.",
            disabled: running || !canLink,
            onChange: (checked) => setApproved(checked ? review : void 0)
          }
        ) }) }) : null
      ] }) : null,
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
        Object.values(notices).filter((n) => n.owner === recoveryOwner).map((notice) => {
          const target = inspections.find((i) => i.target.connectionId === notice.connectionId && i.target.targetProfile === notice.profile);
          const current = outcomes[notice.targetKey];
          const detail = current?.status === "error" && current.snapshotId === notice.snapshotId && current.message;
          const summary = notice.writeVerified ? "Settings were written and verified. Check the backup before retrying." : "Settings may have changed. Refresh and compare before retrying.";
          return /* @__PURE__ */ jsxs6("div", { className: "fmm-banner-warn mb-2", role: "alert", children: [
            /* @__PURE__ */ jsxs6("span", { children: [
              /* @__PURE__ */ jsx6("strong", { children: notice.handle }),
              " \xB7 ",
              notice.profile,
              " on ",
              notice.machine,
              /* @__PURE__ */ jsx6("br", {}),
              detail || `${summary} Recovery snapshot ${notice.snapshotId}`,
              !target?.ok || !target.target.reachable ? /* @__PURE__ */ jsxs6(Fragment3, { children: [
                /* @__PURE__ */ jsx6("br", {}),
                "Original agent unavailable. Reconnect to check or restore the backup."
              ] }) : null
            ] }),
            /* @__PURE__ */ jsx6(Button6, { type: "button", size: "xs", variant: "outline", onClick: () => setNotices((prev) => {
              const next = { ...prev };
              delete next[notice.key];
              return next;
            }), children: "Dismiss" })
          ] }, notice.key);
        }),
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
              const preview = previews[tInfo.key];
              const link = preview?.accessPlan;
              const issues = (preflightMap.get(tInfo.key) ?? []).filter((issue) => !issue.canLinkAccess || !(link?.providers.includes(issue.provider ?? "") || copyAccess && preview?.error));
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
                dec.selected && !blocked && link ? /* @__PURE__ */ jsxs6("div", { className: "fmm-preview-note", children: [
                  link.mechanism === "env" ? "Copy API key" : link.mechanism === "vault" ? "Link via 1Password" : "Enable default login",
                  ": ",
                  link.providers.join(", ")
                ] }) : null,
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
                        ) : null
                      ] })
                    ]
                  },
                  idx
                )) }) : null,
                dec.selected && !blocked ? /* @__PURE__ */ jsx6(ChangeList, { preview: previews[tInfo.key], fallback: insp.tier === "B" }) : null,
                dec.selected && (dec.keepDefaultDelegation || Object.keys(dec.skipPlanes).length) ? /* @__PURE__ */ jsx6(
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
                outcome?.message && outcome.status !== "skipped" && !(recoveryOwner && outcome.status === "error" && outcome.snapshotId) ? /* @__PURE__ */ jsx6("div", { className: "mt-1.5 pl-7 text-xs text-muted-foreground", children: outcome.message }) : null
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
      /* @__PURE__ */ jsx6("span", { className: "fmm-push-summary", role: "status", children: running ? "Applying settings\u2026" : blocked ? "Resolve errors before applying." : !selectedCount ? "Select at least one destination." : !ready ? "Check the preview for each selected agent." : !changed.length && missingAccess ? "Model settings match. Check provider access." : !changed.length ? "All selected agents match." : selectedCount === 1 ? "1 agent will be updated." : `${changed.length} of ${selectedCount} agents will be updated.` }),
      /* @__PURE__ */ jsx6(Button6, { disabled: running, onClick: () => onOpenChange(false), type: "button", variant: "outline", children: "Close" }),
      /* @__PURE__ */ jsxs6(Button6, { disabled: !canApply, onClick: executePush, type: "button", children: [
        /* @__PURE__ */ jsx6(Codicon6, { name: running ? "loading" : "cloud-upload", size: "0.85rem", spinning: running }),
        /* @__PURE__ */ jsx6("span", { children: running ? t("push.pushing") : ready && changed.length ? `Apply to ${changed.length} agent${changed.length === 1 ? "" : "s"}` : t("push.runPush") })
      ] })
    ] })
  ] }) });
}

// src-desktop/components/MatrixWorkspace.tsx
import { Fragment as Fragment4, jsx as jsx7, jsxs as jsxs7 } from "react/jsx-runtime";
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
  const focus = useValue(
    host2.state.focusedSessionOwner ?? host2.state.profile
  );
  const recoveryOwner = typeof focus === "string" ? JSON.stringify([activeConnId, focus]) : focus?.connectionId && focus.profile ? JSON.stringify([focus.connectionId, focus.profile]) : null;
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
  const packOwnerKey = currentPackOwnerKey();
  const packsQuery = useQuery({
    queryKey: ["fmm-packs", packOwnerKey],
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
        const title = target.displayName || target.targetProfile;
        const captured = capturePackFromConfig(insp.rawConfig, {
          name: slugifyProfileName(title),
          title,
          source_hint: target.handle,
          merge_mode: EXACT_SYNC_MERGE
        });
        setSelectedAgentKey(target.key);
        setHasSource(true);
        setSourcePlugins([]);
        setLiveSourceInspection(insp);
        upsertInspections([insp]);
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
  const readSavedProfile = (name, seq) => loadStoredPack(ctx, name).catch((err) => {
    if (seq === void 0 || seq === loadSeqRef.current) host2.notifyError(err, "Could not load preset");
    return null;
  });
  const selectSavedProfile = async (summary) => {
    const seq = ++loadSeqRef.current;
    initialHydratedRef.current = true;
    setLoadingAgent(false);
    const loaded = await readSavedProfile(summary.name, seq);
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
    const slug2 = slugifyProfileName(cleanTitle);
    try {
      const toSave = {
        ...pack,
        name: slug2,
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
    const sourceInsp = activeSourceInspection;
    const enabling = !pack.scope[plane];
    updatePack((prev) => {
      if (plane === "fallback_providers") return withFallbackScope(prev, enabling, sourceFallbacks);
      const next = {
        ...prev,
        scope: { ...prev.scope, [plane]: enabling }
      };
      if (enabling) {
        const raw = sourceInsp?.ok ? sourceInsp.rawConfig : {};
        if (plane === "model" && !next.model) {
          next.model = isPlainObject(raw.model) ? stripSecrets(raw.model) : { provider: "", default: "", reasoning_effort: "" };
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
  const activeSourceInspection = liveSourceInspection?.ok && liveSourceInspection.target.key === selectedAgentKey ? liveSourceInspection : void 0;
  const sourceMainModel = useMemo4(() => {
    const rawModel = activeSourceInspection?.rawConfig?.model;
    return isPlainObject(rawModel) ? rawModel : void 0;
  }, [activeSourceInspection]);
  const sourceFallbacks = useMemo4(() => {
    if (!activeSourceInspection?.ok) return void 0;
    const rawFb = activeSourceInspection.rawConfig.fallback_providers ?? [];
    if (!Array.isArray(rawFb) || rawFb.some((row) => !isPlainObject(row) || typeof row.model !== "string")) return void 0;
    return stripSecrets(rawFb);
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
                      const loaded = await readSavedProfile(summary.name);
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
      /* @__PURE__ */ jsx7(PanelDetail, { children: !hasSource ? /* @__PURE__ */ jsx7("div", { className: "fmm-banner-info", role: "status", children: loadingAgent || targetsQuery.isFetching ? "Reading agent settings\u2026" : "Choose a connected agent or a saved preset to start. Use Advanced to import a preset." }) : /* @__PURE__ */ jsxs7(Fragment4, { children: [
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
        recoveryOwner,
        simpleMode: uiMode === "simple",
        sourceAgentKey: selectedAgentKey || void 0,
        sourceInspection: activeSourceInspection,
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
