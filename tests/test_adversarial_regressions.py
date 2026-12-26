"""Deterministic regression tests for Gate 2 adversarial findings."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from core import schema, storage, writer

try:
    from tests.test_atomic_writer import FakeHermesConfigModule, _sample_pack
except ImportError:
    from test_atomic_writer import FakeHermesConfigModule, _sample_pack


def _find_node_and_esbuild() -> tuple[str | None, Path | None]:
    node_bin = shutil.which("node")
    esbuild_bin = PLUGIN_ROOT / "node_modules" / ".bin" / "esbuild"
    if sys.platform == "win32":
        # npm's extensionless shim is a POSIX shell script on Windows.
        esbuild_bin = PLUGIN_ROOT / "node_modules" / "esbuild" / "bin" / "esbuild"
    if not node_bin or not esbuild_bin.is_file():
        return None, None
    return node_bin, esbuild_bin


def _run_ts_probe(body_ts: str) -> None:
    node_bin, esbuild_bin = _find_node_and_esbuild()
    if not node_bin or not esbuild_bin:
        raise unittest.SkipTest("node or local esbuild not available")

    with tempfile.TemporaryDirectory() as tmp:
        tdir = Path(tmp)
        mock_sdk = tdir / "mock_sdk.ts"
        mock_sdk.write_text(
            """
export const host: any = {
  connections: async () => [],
  agents: async () => null,
  profileRoutes: async () => null,
  profiles: { list: async () => ({ profiles: [{ name: 'default' }] }) },
  request: async () => { throw new Error('not mocked') },
  requestProfile: async () => { throw new Error('not mocked') },
  retainProfileSocket: async () => () => {},
  notify: () => {},
  notifyError: () => {},
  onEvent: () => () => {},
  navigate: () => {}
}
export function catalogProviderMatches(cp: { slug: string; name?: string; aliases?: string[] }, id: string): boolean {
  const t = id.trim().toLowerCase()
  return cp.slug.toLowerCase() === t || (cp.name?.toLowerCase() === t) || Boolean(cp.aliases?.some(a => a.toLowerCase() === t))
}
export function randomUuid(): string { return '12345678-1234-4234-8234-123456789abc' }
export function reasoningEffortLabel(v: string): string { return v || 'default' }
""",
            encoding="utf-8",
        )

        probe_ts = tdir / "probe.ts"
        pack_utils_ts = (PLUGIN_ROOT / "src-desktop" / "pack-utils.ts").as_posix()
        transport_ts = (PLUGIN_ROOT / "src-desktop" / "transport.ts").as_posix()
        probe_ts.write_text(
            f"""
import assert from 'node:assert/strict'
import {{ host }} from '@hermes/plugin-sdk'
import {{ normalizePack, stripSecrets, validatePack }} from {json.dumps(pack_utils_ts)}
import {{ deleteStoredPack, detectRequiredPluginsForPack, inspectTarget, listStoredPacks, loadStoredPack, pushPackToTarget, saveStoredPack }} from {json.dumps(transport_ts)}

function makeCtx() {{
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  return {{
    storage: {{
      get: <T,>(k: string, fb: T) => (store.has(k) ? (store.get(k) as T) : fb),
      set: (k: string, v: unknown) => store.set(k, v),
      remove: (k: string) => store.delete(k)
    }},
    files: {{
      read: async (_s: string, p: string) => files.get(p) ?? '',
      write: async (_s: string, p: string, d: string) => {{ files.set(p, d) }},
      delete: async (_s: string, p: string) => {{ files.delete(p) }}
    }}
  }} as any
}}

function basePack() {{
  return normalizePack({{
    version: 1,
    name: 'probe-pack',
    auxiliary: {{ vision: {{ provider: 'google-ai-ultra', model: 'gemini-4-carbon' }} }},
    delegation: {{
      backend: 'model_map',
      backends: {{
        model_map: {{
          default: 'R1',
          options: [{{ name: 'R1', description: 'd', provider: 'google-ai-ultra', model: 'gemini-4-hydrogen' }}],
          presets: []
        }}
      }}
    }},
    moa: {{
      default_preset: 'default',
      presets: {{
        default: {{
          enabled: true,
          reference_models: [{{ provider: 'openai-codex', model: 'gpt-6.1-sol', enabled: true }}],
          aggregator: {{ provider: 'google-ai-ultra', model: 'gemini-4-carbon' }},
          fanout: 'user_turn'
        }}
      }}
    }}
  }})
}}

async function main() {{
{body_ts}
}}

main().catch(err => {{ console.error(err); process.exit(1) }})
""",
            encoding="utf-8",
        )

        out_mjs = tdir / "probe.mjs"
        build_proc = subprocess.run(
            [
                *([node_bin] if sys.platform == "win32" else []),
                str(esbuild_bin),
                str(probe_ts),
                "--bundle",
                "--platform=node",
                "--format=esm",
                f"--alias:@hermes/plugin-sdk={mock_sdk}",
                f"--outfile={out_mjs}",
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if build_proc.returncode != 0:
            raise AssertionError(f"esbuild failed:\n{build_proc.stderr}")

        run_proc = subprocess.run(
            [node_bin, str(out_mjs)],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if run_proc.returncode != 0:
            raise AssertionError(
                f"TS regression probe failed:\nSTDOUT:\n{run_proc.stdout}\nSTDERR:\n{run_proc.stderr}"
            )


class TestAdversarialRegressions(unittest.TestCase):
    def test_concurrent_apply_pack_atomic_returns_revision_conflict(self) -> None:
        """Two racing apply_pack_atomic calls must serialize CAS: 1 wins, 1 gets revision_conflict."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            cfg_mod = FakeHermesConfigModule(root / "home")
            data_dir = root / "data"
            cfg_mod._persist(
                cfg_mod.config_path,
                {
                    "agent": {"max_turns": 10},
                    "auxiliary": {"vision": {"provider": "openrouter", "model": "v0"}},
                    "delegation": {"backend": "default", "provider": "", "model": ""},
                    "moa": _sample_pack()["moa"],
                },
            )

            p1 = _sample_pack("race-a")
            p1["auxiliary"]["vision"]["model"] = "model-a"
            p2 = _sample_pack("race-b")
            p2["auxiliary"]["vision"]["model"] = "model-b"

            barrier = threading.Barrier(2, timeout=5)
            orig_version = writer._config_version
            per_thread = threading.local()

            def synced_version(config_module: FakeHermesConfigModule, path: Path):
                version = orig_version(config_module, path)
                if not getattr(per_thread, "captured_version", False):
                    per_thread.captured_version = True
                    barrier.wait()
                return version

            results: list[dict] = []
            lock = threading.Lock()
            with (
                mock.patch.object(writer, "_hermes_config", cfg_mod),
                mock.patch.object(writer, "_config_version", side_effect=synced_version),
            ):
                m0 = cfg_mod.config_path.stat().st_mtime_ns / 1_000_000_000

                def worker(pack: dict) -> None:
                    res = writer.apply_pack_atomic(
                        pack, expected_mtime=m0, max_snapshots=1, base_dir=data_dir
                    )
                    with lock:
                        results.append(res)

                t1 = threading.Thread(target=worker, args=(p1,))
                t2 = threading.Thread(target=worker, args=(p2,))
                t1.start()
                t2.start()
                t1.join(timeout=10)
                t2.join(timeout=10)

            oks = [r for r in results if r.get("ok") is True]
            conflicts = [r for r in results if r.get("code") == "revision_conflict"]
            self.assertEqual(len(oks), 1, f"Expected 1 winner, got: {results}")
            self.assertEqual(
                len(conflicts),
                1,
                f"Expected loser to get revision_conflict, got: {results}",
            )
            self.assertEqual(
                [snap["snapshot_id"] for snap in storage.list_snapshots(base_dir=data_dir)],
                [oks[0]["snapshot_id"]],
            )

    def test_validate_pack_rejects_non_finite_floats_in_extra_body(self) -> None:
        """NaN/Infinity nested inside extra_body must be rejected by validate_pack."""
        for bad_val in (float("nan"), float("inf"), float("-inf")):
            pack = _sample_pack("nan-extra-body")
            pack["auxiliary"]["vision"]["extra_body"] = {"bad_float": bad_val}
            issues = schema.validate_pack(pack)
            errs = [i for i in issues if i.severity == "error"]
            self.assertTrue(
                errs,
                f"validate_pack failed to reject non-finite float {bad_val!r} in extra_body",
            )

    def test_ts_pack_utils_secret_stripping_and_validation_edge_cases(self) -> None:
        """TS stripSecrets and validatePack must match Python core secret and container rules."""
        _run_ts_probe(
            """
  const stripped = stripSecrets({
    auxiliary: { vision: { bearer_token: 'btok-raw', extra_body: { secret_key: 'skey-raw' } } }
  })
  assert.equal(JSON.stringify(stripped).includes('btok-raw'), false, 'bearer_token leaked in stripSecrets')
  assert.equal(JSON.stringify(stripped).includes('skey-raw'), false, 'secret_key leaked in stripSecrets')

  const badFanout = structuredClone(basePack()) as any
  badFanout.moa.presets.default.fanout = 'every_n:0'
  assert.ok(validatePack(badFanout).some(i => i.severity === 'error'), 'every_n:0 must be rejected by validatePack')

  const badDictPresets = structuredClone(basePack()) as any
  badDictPresets.delegation.backends.model_map.presets = { bad: { default: 'R1', options: [] } }
  assert.ok(validatePack(badDictPresets).some(i => i.severity === 'error'), 'dict delegation presets must be rejected by validatePack')

  const badListMoa = structuredClone(basePack()) as any
  badListMoa.moa.presets = [{ name: 'default' }]
  assert.ok(validatePack(badListMoa).some(i => i.severity === 'error'), 'list moa.presets must be rejected without throwing')
"""
        )

    def test_ts_tier_b_preserves_target_model_map_api_key_in_place(self) -> None:
        """Preserve a keyed route during safe sibling edits and refuse rewriting its array."""
        _run_ts_probe(
            """
  const pack = basePack()
  const target: any = {
    key: 'ssh-1::default',
    connectionId: 'ssh-1',
    connectionLabel: 'Remote',
    connectionKind: 'remote',
    profile: 'default',
    targetProfile: 'default',
    handle: '@default-remote',
    reachable: true,
    route: { connectionId: 'ssh-1', mode: 'remote', profile: 'default', targetProfile: 'default' }
  }
  const targetState: any = {
    delegation: { ...structuredClone(pack.delegation), backend: 'default' }
  }
  const route = targetState.delegation.backends.model_map.options[0]
  route.api_key = 'sk-keep-route'
  const cliWrites: string[][] = []
  let mtime = 42

  host.requestProfile = async (_r: any, method: string, params: any) => {
    if (method === 'plugin.fleet-model-matrix.ping' || method === 'plugin.fleet-model-matrix.apply_pack') {
      const err: any = new Error('Method not found')
      err.code = -32601
      throw err
    }
    if (method === 'config.get' && params?.key === 'mtime') return { mtime }
    if (method === 'config.get' && params?.key === 'full') return { config: structuredClone(targetState) }
    if (method === 'model.options') return { providers: [{ slug: 'google-ai-ultra', configured: true }, { slug: 'openai-codex', configured: true }] }
    if (method === 'runtime.describe') return { plugins: ['advanced-delegation'] }
    if (method === 'cli.exec') {
      const argv: string[] = params.argv
      cliWrites.push(argv)
      assert.deepEqual(argv, ['-p', 'default', 'config', 'set', '--force', 'delegation.backend', 'model_map'])
      targetState.delegation.backend = 'model_map'
      mtime += 1
      return { code: 0, stdout: 'ok', blocked: false }
    }
    return {}
  }

  const insp = await inspectTarget(target)
  assert.equal(insp.tier, 'B')
  const decision = {
    selected: true, skipPlanes: { auxiliary: true, moa: true }, keepDefaultDelegation: false, providerRemap: {}
  }
  const unavailableTierA = await pushPackToTarget(makeCtx(), { ...insp, tier: 'A' }, pack, decision)
  assert.equal(unavailableTierA.tier, 'A')
  assert.equal(unavailableTierA.status, 'error')
  assert.deepEqual(cliWrites, [])

  const changedRoute = structuredClone(pack)
  changedRoute.delegation.backends!.model_map!.options[0].description = 'New route description'
  const refused = await pushPackToTarget(makeCtx(), insp, changedRoute, decision)
  assert.equal(refused.status, 'error')
  assert.match(refused.message || '', /delegation[.]backends[.]model_map[.]options.*credentials/)
  assert.deepEqual(cliWrites, [])
  assert.equal(targetState.delegation.backend, 'default')

  const outcome = await pushPackToTarget(makeCtx(), insp, pack, decision)
  assert.equal(outcome.tier, 'B')
  assert.equal(outcome.status, 'verified', outcome.message)
  assert.equal(cliWrites.length, 1)
  assert.equal(targetState.delegation.backend, 'model_map')
  assert.equal(targetState.delegation.backends.model_map.options[0].api_key, 'sk-keep-route')
"""
        )

    def test_ts_tier_b_readback_mismatch_is_not_reported_verified(self) -> None:
        """Tier-B config.get readback mismatch must not return status === 'verified'."""
        _run_ts_probe(
            """
  const pack = basePack()
  const target: any = {
    key: 'ssh-2::default',
    connectionId: 'ssh-2',
    connectionLabel: 'Remote',
    connectionKind: 'remote',
    profile: 'default',
    targetProfile: 'default',
    handle: '@default-remote',
    reachable: true,
    route: { connectionId: 'ssh-2', mode: 'remote', profile: 'default', targetProfile: 'default' }
  }

  host.requestProfile = async (_r: any, method: string, params: any) => {
    if (method === 'plugin.fleet-model-matrix.ping') {
      const err: any = new Error('Method not found')
      err.code = -32601
      throw err
    }
    if (method === 'config.get' && params?.key === 'mtime') return { mtime: 42 }
    if (method === 'config.get' && params?.key === 'full') {
      return { config: { auxiliary: { vision: { provider: 'openrouter', model: 'stale' } }, delegation: { backend: 'default' }, moa: { default_preset: 'old', presets: {} } } }
    }
    if (method === 'model.options') return { providers: [{ slug: 'google-ai-ultra', configured: true }] }
    if (method === 'runtime.describe') return { plugins: ['advanced-delegation'] }
    if (method === 'cli.exec') return { code: 0, stdout: 'ok', blocked: false }
    return {}
  }

  const insp = await inspectTarget(target)
  const outcome = await pushPackToTarget(makeCtx(), insp, pack, {
    selected: true, skipPlanes: {}, keepDefaultDelegation: false, providerRemap: {}
  })
  assert.notEqual(outcome.status, 'verified', 'Tier-B readback mismatch must not report verified')
"""
        )

    def test_ts_inspect_cli_output_ctx_files_text_and_profile_guard(self) -> None:
        """Verify Tier-B cli.exec output field, real ctx.files readText/writeText/trash, and cross-profile Tier-A rejection."""
        _run_ts_probe(
            """
  // 1. Cross-profile Tier-A ping/inspect_profile mismatch must fall back to Tier-B cli.exec (output field)
  const target: any = {
    key: 'local::default',
    connectionId: 'local',
    connectionLabel: 'This device',
    connectionKind: 'local',
    profile: 'default',
    targetProfile: 'default',
    handle: '@default',
    reachable: true,
    route: { connectionId: 'local', mode: 'local', profile: 'default', targetProfile: 'default' }
  }

  host.requestProfile = async (_r: any, method: string, params: any) => {
    if (method === 'plugin.fleet-model-matrix.ping') {
      // Simulates multiplexed gateway answering from citadel instead of default
      return { ok: true, profile: 'citadel' }
    }
    if (method === 'config.get' && params?.key === 'mtime') return { mtime: 77 }
    if (method === 'config.get' && params?.key === 'full') return { config: { model: { provider: 'google-ai-ultra', default: 'gemini-4-hydrogen' } } }
    if (method === 'model.options') return { providers: [{ slug: 'openai-codex', configured: true }] }
    if (method === 'runtime.describe') return { plugins: ['advanced-delegation'] }
    if (method === 'cli.exec') {
      const section = params?.argv?.[4]
      if (section === 'auxiliary') {
        return { code: 0, blocked: false, output: JSON.stringify({ compression: { provider: 'openai-codex', model: 'gpt-6-luna-900k', reasoning_effort: 'minimal' } }) }
      }
      if (section === 'delegation') {
        return { code: 0, blocked: false, output: JSON.stringify({ backend: 'model_map', backends: { model_map: { default: 'Sol', options: [{ name: 'Sol', description: 'Primary', provider: 'openai-codex', model: 'gpt-6.1-sol' }] } } }) }
      }
      if (section === 'moa') {
        return { code: 0, blocked: false, output: JSON.stringify({ default_preset: 'default', presets: { default: { enabled: true, reference_models: [{ provider: 'openai-codex', model: 'gpt-6.1-sol', enabled: true }], aggregator: { provider: 'google-ai-ultra', model: 'gemini-4-carbon' } } } }) }
      }
      return { code: 1, blocked: false, output: 'Config key not set: ' + section }
    }
    return {}
  }

  const insp = await inspectTarget(target, { foreground: true })
  assert.equal(insp.ok, true)
  assert.equal(insp.tier, 'B', 'Mismatched Tier-A profile must be rejected')
  assert.equal(insp.normalizedAux.compression.model, 'gpt-6-luna-900k')
  assert.equal(insp.normalizedDelegation.backends.model_map.options.length, 1)

  // 2. Real SDK ctx.files (readText / writeText / trash) with flat filenames
  const disk = new Map<string, string>()
  const mem = new Map<string, unknown>()
  const realSdkCtx: any = {
    id: 'fleet-model-matrix',
    storage: {
      get: (k: string, fb: unknown) => (mem.has(k) ? mem.get(k) : fb),
      set: (k: string, v: unknown) => { mem.set(k, v) },
      remove: (k: string) => { mem.delete(k) }
    },
    files: {
      readText: async (_folder: string, name: string) => {
        if (!disk.has(name)) return { ok: false, error: 'ENOENT' }
        return { ok: true, text: disk.get(name) }
      },
      writeText: async (_folder: string, name: string, text: string) => {
        assert.equal(name.includes('/'), false, 'Real SDK ctx.files must receive flat filenames')
        disk.set(name, text)
        return { ok: true }
      },
      trash: async (_folder: string, name: string) => {
        disk.delete(name)
        return { ok: true }
      }
    }
  }
  host.request = async () => { throw new Error('-32601') }

  const p = basePack()
  p.name = 'flat-sdk-pack'
  await saveStoredPack(realSdkCtx, p)
  assert.equal(disk.has('pack--flat-sdk-pack.json'), true)
  assert.equal(disk.has('packs-index.json'), true)

  mem.clear() // Force read from ctx.files.readText
  const loaded = await loadStoredPack(realSdkCtx, 'flat-sdk-pack')
  assert.equal(loaded?.name, 'flat-sdk-pack')
  const listed = await listStoredPacks(realSdkCtx)
  assert.equal(listed.length, 1)

  await deleteStoredPack(realSdkCtx, 'flat-sdk-pack')
  assert.equal(disk.has('pack--flat-sdk-pack.json'), false)
"""
        )

    def test_ts_auto_enable_plugins_and_tier_b_reconciles_to_zero(self) -> None:
        """Verify required plugin detection (skipping disabled source plugins), auto-enable/install
        before push, credential-preserving Tier-B writes, and 0-diff reconciliation."""
        _run_ts_probe(
            """
  const { capturePackFromConfig, buildStructuralDiff } = await import(""" + json.dumps((PLUGIN_ROOT / "src-desktop" / "pack-utils.ts").as_posix()) + """)

  const sourceCfg: any = {
    auxiliary: {
      vision: { provider: 'google-ai-ultra', model: 'gemini-4-carbon' },
      alchemy_task_checkpoint: { provider: 'google-ai-ultra', model: 'gemini-4-neon', reasoning_effort: 'medium' },
      hermes_mini_narration: { provider: 'openai-codex', model: 'gpt-6-luna' }
    },
    delegation: {
      backend: 'model_map',
      max_iterations: 185,
      backends: {
        model_map: {
          default: 'Sol',
          options: [{ name: 'Sol', description: 'Primary', provider: 'openai-codex', model: 'gpt-6.1-sol' }]
        }
      }
    },
    moa: {
      default_preset: 'default',
      presets: {
        default: {
          enabled: true,
          reference_models: [{ provider: 'claude-subscription-directsdk-experimental', model: 'claude-opus-5-5[1m]', enabled: true }],
          aggregator: { provider: 'openai-codex', model: 'gpt-6.1-sol' },
          max_tokens: 4096,
          fanout: 'user_turn'
        }
      }
    }
  }

  const sourcePlugins: any[] = [
    { name: 'advanced-delegation', key: 'advanced-delegation', status: 'enabled', catalog_name: 'advanced-delegation' },
    { name: 'alchemy-task', key: 'alchemy-task', status: 'enabled', catalog_name: 'alchemy-task' },
    { name: 'hermes-mini', key: 'hermes-mini', status: 'disabled', catalog_name: 'hermes-mini' },
    { name: 'claude-subscription-directsdk-experimental', key: 'claude-subscription-directsdk-experimental', status: 'enabled', catalog_name: 'claude-subscription-directsdk-experimental' }
  ]

  const pack = capturePackFromConfig(sourceCfg, {
    name: 'kosmos-std',
    title: 'Kosmos Standard',
    merge_mode: { auxiliary: 'replace', delegation: 'replace', moa: 'replace' }
  })

  // Self-diff must be 0 even with max_tokens passthrough and sparse aux slots
  const selfDiff = buildStructuralDiff(sourceCfg, pack, pack.scope)
  assert.equal(selfDiff.total_changes, 0, 'Self-diff must be 0')

  // Required plugins: includes advanced-delegation, alchemy-task, claude-subscription; skips disabled hermes-mini
  const req = detectRequiredPluginsForPack(pack, pack.scope, sourcePlugins)
  const reqNames = req.map(r => r.name).sort()
  assert.deepEqual(reqNames, ['advanced-delegation', 'alchemy-task', 'claude-subscription-directsdk-experimental'])

  // Simulate destination agent @drone: advanced-delegation disabled, alchemy-task missing, claude already enabled
  const target: any = {
    key: 'local::drone',
    connectionId: 'local',
    connectionLabel: 'This device',
    connectionKind: 'local',
    profile: 'drone',
    targetProfile: 'drone',
    handle: '@drone',
    reachable: true,
    route: { connectionId: 'local', mode: 'local', profile: 'drone', targetProfile: 'drone' }
  }
  const destState: any = {
    auxiliary: { vision: { provider: 'google-ai-ultra', model: 'old', api_key: 'sk-preserve-me' } }
  }
  const calls: string[] = []
  let cliSetCount = 0
  const provider = 'claude-subscription-directsdk-experimental'
  const requirement = { name: provider, key: provider, providers: [provider] }
  const expectedProof = { route: target.route, params: { profile: 'drone', live_requirements: [requirement] } }
  const proofRequests: unknown[] = []
  let proofAvailable = false

  host.requestProfile = async (route: any, method: string, params: any) => {
    calls.push(method + ':' + (params?.action || params?.key || (params?.argv ? params.argv.join(' ') : '')))
    if (method === 'plugin.fleet-model-matrix.ping') {
      // Ordinary discovery must still select Tier B. Only the explicit registration probe can succeed.
      if (params?.live_requirements !== undefined) {
        proofRequests.push(structuredClone({ route, params }))
        if (proofAvailable) return {
          ok: true, plugin: 'fleet-model-matrix', profile: 'drone',
          live_requirements: [{ ...requirement, enabled: true, commands: 0, error: '' }]
        }
      }
      const err: any = new Error('Method not found'); err.code = -32601; throw err
    }
    if (method === 'config.get' && params?.key === 'mtime') return { mtime: 10 }
    if (method === 'config.get' && params?.key === 'full') return { config: structuredClone(destState) }
    if (method === 'model.options') return { providers: [{ slug: 'openai-codex', configured: true }, { slug: 'google-ai-ultra', configured: true }, { slug: 'claude-subscription-directsdk-experimental', configured: true }] }
    if (method === 'runtime.describe') return { plugins: [] }
    if (method === 'plugins.manage' && params?.action === 'list') {
      return {
        plugins: [
          { name: 'advanced-delegation', key: 'advanced-delegation', status: 'disabled' },
          { name: 'claude-subscription-directsdk-experimental', key: 'claude-subscription-directsdk-experimental', status: 'enabled' }
        ]
      }
    }
    if (method === 'plugins.manage' && params?.action === 'toggle') return { ok: true }
    if (method === 'plugins.manage' && params?.action === 'install') return { ok: true }
    if (method === 'cli.exec') {
      cliSetCount += 1
      const argv: string[] = params.argv
      assert.equal(argv.includes('--force'), true, 'Tier-B section write must pass --force')
      const [key, serialized] = argv.slice(-2)
      assert.equal(serialized.includes('sk-preserve-me'), false, 'Credentials must stay on the target')
      let val: unknown = serialized
      try { val = JSON.parse(serialized) } catch { /* CLI keeps ordinary strings as strings. */ }
      const parts = key.split('.')
      const leaf = parts.pop()!
      const dest = parts.reduce((record, part) => record[part] ??= {}, destState)
      dest[leaf] = val
      return { code: 0, output: 'ok', blocked: false }
    }
    return {}
  }

  const insp = await inspectTarget(target, { foreground: true })
  assert.equal(insp.tier, 'B')
  // Isolate the already-enabled MoA provider: missing proof must not trigger any writes.
  const before = structuredClone(destState)
  const refused = await pushPackToTarget(
    makeCtx(), insp, pack,
    { selected: true, skipPlanes: { auxiliary: true, delegation: true }, keepDefaultDelegation: false, providerRemap: {} },
    { autoEnablePlugins: true, sourcePlugins }
  )
  assert.deepEqual(proofRequests, [expectedProof])
  assert.equal(refused.status, 'error')
  assert.match(refused.message, /provider registration/i)
  assert.equal(cliSetCount, 0)
  const writes = ['plugins.manage:install', 'plugins.manage:toggle', 'config.set:', 'plugin.fleet-model-matrix.apply_pack:']
  assert.deepEqual(calls.filter(c => writes.some(prefix => c.startsWith(prefix))), [])
  assert.deepEqual(destState, before)

  proofAvailable = true
  proofRequests.length = 0
  const outcome = await pushPackToTarget(
    makeCtx(),
    insp,
    pack,
    { selected: true, skipPlanes: {}, keepDefaultDelegation: false, providerRemap: {} },
    { autoEnablePlugins: true, sourcePlugins }
  )

  assert.deepEqual(proofRequests, [expectedProof])
  assert.equal(outcome.status, 'verified', outcome.message)
  assert.equal(outcome.tier, 'B')
  assert.deepEqual((outcome.enabledPlugins || []).sort(), ['advanced-delegation', 'alchemy-task'])
  assert.ok(cliSetCount >= 3, 'Tier-B should update the selected routing sections')
  assert.equal(destState.auxiliary.vision.api_key, 'sk-preserve-me', 'Target api_key must be preserved')
  assert.equal(buildStructuralDiff(destState, pack, pack.scope).total_changes, 0, 'Post-push diff must be 0')
"""
        )

    def test_ts_tier_b_fetches_fallback_providers_and_validates_entries(self) -> None:
        """Tier-B cli.exec inspection must fetch fallback_providers & providers, and validatePack must validate fallback entries."""
        _run_ts_probe(
            """
  const target: any = {
    key: 'local::default',
    connectionId: 'local',
    connectionLabel: 'This device',
    connectionKind: 'local',
    profile: 'default',
    targetProfile: 'default',
    handle: '@default',
    reachable: true,
    route: { connectionId: 'local', mode: 'local', profile: 'default', targetProfile: 'default' }
  }

  host.requestProfile = async (_r: any, method: string, params: any) => {
    if (method === 'plugin.fleet-model-matrix.ping') {
      const err: any = new Error('Method not found')
      err.code = -32601
      throw err
    }
    if (method === 'config.get' && params?.key === 'mtime') return { mtime: 88 }
    if (method === 'config.get' && params?.key === 'full') return { config: {} }
    if (method === 'model.options') return { providers: [{ slug: 'openai-codex', configured: true }] }
    if (method === 'runtime.describe') return { plugins: [] }
    if (method === 'cli.exec') {
      const section = params?.argv?.[4]
      if (section === 'fallback_providers') {
        return {
          code: 0,
          blocked: false,
          output: JSON.stringify([
            { provider: 'openai-codex', model: 'gpt-6.2-sol' },
            { provider: 'nous', model: 'deepseek/deepseek-v4-pro-0813' }
          ])
        }
      }
      if (section === 'providers') {
        return {
          code: 0,
          blocked: false,
          output: JSON.stringify({
            'custom-lan': { base_url: 'http://127.0.0.1:8000/v1', api_key: 'sk-secret-strip', key_env: 'LAN_KEY' }
          })
        }
      }
      return { code: 1, blocked: false, output: 'Config key not set: ' + section }
    }
    return {}
  }

  const insp = await inspectTarget(target, { foreground: true })
  assert.equal(insp.ok, true)
  assert.equal(Array.isArray(insp.rawConfig.fallback_providers), true)
  assert.equal((insp.rawConfig.fallback_providers as any[]).length, 2)
  assert.equal((insp.rawConfig.providers as any)['custom-lan'].api_key, '')

  const goodPack = basePack()
  goodPack.scope.fallback_providers = true
  goodPack.fallback_providers = [
    { provider: 'openai-codex', model: 'gpt-6.2-sol' },
    { provider: 'nous', model: 'deepseek/deepseek-v4-pro-0813' }
  ]
  assert.equal(validatePack(goodPack).filter(i => i.severity === 'error').length, 0)

  const badPack = basePack()
  badPack.scope.fallback_providers = true
  badPack.fallback_providers = [{ provider: 'openai-codex', model: '' }]
  assert.equal(
    validatePack(badPack).some(i => i.severity === 'error' && i.code === 'missing_fallback_model'),
    true
  )
"""
        )

    def test_ts_quick_inspect_skips_slow_probes_and_rescues_timeout_via_cli(self) -> None:
        """quick: true must load model_map routing using only config.get without calling model.options, and rescue config.get failure via cli.exec."""
        _run_ts_probe(
            """
  const target: any = {
    key: 'local::default',
    connectionId: 'local',
    connectionLabel: 'This device',
    connectionKind: 'local',
    profile: 'default',
    targetProfile: 'default',
    handle: '@default',
    reachable: true,
    route: { connectionId: 'local', mode: 'local', profile: 'default', targetProfile: 'default' }
  }

  // 1. Happy path: quick mode must NOT invoke slow model.options / runtime.describe / cli.exec
  const called: string[] = []
  host.requestProfile = async (_r: any, method: string, params: any) => {
    called.push(method)
    if (method === 'config.get' && params?.key === 'full') {
      return {
        config: {
          delegation: {
            backend: 'model_map',
            backends: {
              model_map: {
                default: 'Sol',
                options: [
                  { name: 'Sol', description: 'Primary route', provider: 'openai-codex', model: 'gpt-6.1-sol' },
                  { name: 'Security', description: 'Security route', provider: 'nous', model: 'moonshotai/kimi-k3' }
                ]
              }
            }
          },
          auxiliary: { vision: { provider: 'openai-codex', model: 'gpt-6.1-terra-900k' } },
          fallback_providers: [{ provider: 'openai-codex', model: 'gpt-6.2-sol' }]
        }
      }
    }
    if (method === 'config.get' && params?.key === 'mtime') return { mtime: 99 }
    throw new Error(`Unexpected slow method in quick mode: ${method}`)
  }

  const fastInsp = await inspectTarget(target, { foreground: true, quick: true })
  assert.equal(fastInsp.ok, true)
  assert.equal(fastInsp.normalizedDelegation.backend, 'model_map')
  assert.equal(fastInsp.normalizedDelegation.backends?.model_map?.options.length, 2)
  assert.equal(called.includes('model.options'), false)
  assert.equal(called.includes('cli.exec'), false)

  // 2. Rescue path: if config.get(full) throws/times out, quick mode rescues via throttled cli.exec
  let explicitMissing = false
  host.requestProfile = async (_r: any, method: string, params: any) => {
    if (method === 'config.get' && params?.key === 'full') throw new Error('Timed out')
    if (method === 'config.get' && params?.key === 'mtime') return { mtime: 100 }
    if (method === 'cli.exec') {
      const section = params?.argv?.[4]
      if (section === 'delegation') {
        return {
          code: 0,
          blocked: false,
          output: JSON.stringify({
            backend: 'model_map',
            backends: { model_map: { default: 'Sol', options: [{ name: 'Sol', description: 'Primary', provider: 'openai-codex', model: 'gpt-6.1-sol' }] } }
          })
        }
      }
      return { code: 1, blocked: false, output: explicitMissing ? 'Config key not set: ' + section : '' }
    }
    throw new Error('Method not found')
  }

  const partial = await inspectTarget(target, { foreground: true, quick: true })
  assert.equal(partial.ok, false)
  assert.match(partial.error, /auxiliary/)
  assert.deepEqual(partial.rawConfig, {})

  explicitMissing = true
  const rescued = await inspectTarget(target, { foreground: true, quick: true })
  assert.equal(rescued.ok, true)
  assert.equal(rescued.normalizedDelegation.backend, 'model_map')
  assert.equal(rescued.normalizedDelegation.backends?.model_map?.options.length, 1)
"""
        )


if __name__ == "__main__":
    unittest.main()
