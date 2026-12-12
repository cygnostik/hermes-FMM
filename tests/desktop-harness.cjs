const { buildSync } = require('esbuild')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const bundle = buildSync({
  entryPoints: [path.resolve(__dirname, '../src-desktop/transport.ts')],
  platform: 'node', bundle: true, write: false, format: 'cjs',
  external: ['@hermes/plugin-sdk']
}).outputFiles[0].text

// Load the real transport with a per-test, offline SDK. No real host or profile access.
exports.loadTransport = function loadTransport(hostMock) {
  const sdk = {
    host: hostMock, randomUuid: randomUUID,
    catalogProviderMatches: (entry, id) => entry.slug === id || entry.aliases?.includes(id)
  }
  const module = { exports: {} }
  require('node:vm').runInThisContext('(function(module, require){' + bundle + '\n})')(
    module, id => {
      if (id !== '@hermes/plugin-sdk') throw Error('Unexpected module ' + id)
      return sdk
    }
  )
  return module.exports
}
