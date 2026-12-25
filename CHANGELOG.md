# Changelog

## 1.0.0

- First release.
- Scanner (`npx @elberpg/ex-native-setup`): which library adds each native permission, missing iOS texts, the final text of each permission and what it replaces, overlaps between libraries, libraries your code does not import, background audio and Google Play forms. In English, or in Spanish with `--lang es`, with `--json` and `--strict`.
- Config plugin: `backgroundAudio`, `blockAudioCapture`, `removePermissions` and `permissionTexts`.
- One-line scan during `expo prebuild`.
- Expo SDK 54 or newer.
