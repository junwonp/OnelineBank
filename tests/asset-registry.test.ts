import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { z } from 'zod';

const requireFromRoot = createRequire(resolve('package.json'));
const packageRoot = dirname(requireFromRoot.resolve('react-native-css/package.json'));
const packageJson: unknown = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8'));
const { exports: packageExports } = z
  .object({
    exports: z.object({
      './components': z.object({
        source: z.string(),
        import: z.object({ default: z.string() }),
        require: z.object({ default: z.string() }),
      }),
    }),
  })
  .parse(packageJson);

const components = packageExports['./components'];
const entries = {
  source: components.source,
  import: components.import.default,
  require: components.require.default,
} as const;

for (const [entry, relativePath] of Object.entries(entries)) {
  test(`${entry} component shim lazily re-exports the shared AssetRegistry`, () => {
    // Given the published shim and a native host with an asset registry
    const assets = new Map<number, { readonly name: string }>();
    const registry = {
      registerAsset(asset: { readonly name: string }): number {
        const id = assets.size + 1;
        assets.set(id, asset);
        return id;
      },
      getAssetByID(id: number): { readonly name: string } | undefined {
        return assets.get(id);
      },
    };
    let nativeRequireCount = 0;
    const shim: { exports: Record<string, unknown> } = { exports: {} };
    const filePath = resolve(packageRoot, relativePath);

    // When the actual CommonJS shim is evaluated without loading native modules
    runInNewContext(
      readFileSync(filePath, 'utf8'),
      {
        module: shim,
        require: (specifier: string) => {
          assert.equal(specifier, 'react-native');
          nativeRequireCount += 1;
          return { AssetRegistry: registry };
        },
      },
      { filename: filePath },
    );

    // Then native loading stays lazy and the existing styled View getter remains
    assert.equal(nativeRequireCount, 0);
    assert.equal(typeof Object.getOwnPropertyDescriptor(shim.exports, 'View')?.get, 'function');

    const actualRegistry = z
      .custom<typeof registry>((value) => value === registry)
      .parse(shim.exports.AssetRegistry);
    assert.equal(nativeRequireCount, 1);
    const asset = { name: entry };
    assert.strictEqual(actualRegistry.getAssetByID(actualRegistry.registerAsset(asset)), asset);
  });
}
