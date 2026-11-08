# Dependency Patches

## react-native-css 3.1.0-rc.0

NativeWind redirects React Native imports through this package's components shim.
Its explicit re-export list omits `AssetRegistry`, which Expo Asset needs when
loading icon fonts. The patch restores the lazy public export in the source and
both published CommonJS entrypoints without changing component styling.

Upstream: [issue #506](https://github.com/nativewind/react-native-css/issues/506)
and [PR #504](https://github.com/nativewind/react-native-css/pull/504).

Run `pnpm run test:assets` to verify the installed entrypoints. Keep the patch until
an upstream release includes the export and those tests pass without it.
