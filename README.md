# @elberpg/ex-native-setup

Native permissions for Expo, without surprises: **see which library adds each one**, remove the ones you do not use, write the texts iOS shows, and turn on background audio.  
A scanner and a config plugin. Nothing is added to your JavaScript bundle.

[![npm version](https://img.shields.io/npm/v/@elberpg/ex-native-setup.svg)](https://www.npmjs.com/package/@elberpg/ex-native-setup)
[![license](https://img.shields.io/npm/l/@elberpg/ex-native-setup.svg)](./LICENSE)
[![platform](https://img.shields.io/badge/platform-Expo-blue.svg)](https://expo.dev)

> **Spanish docs:** [README_ES.md](./README_ES.md)

---

## Preview

![The scan lists every permission and the libraries that add it](./screenshots/scan.png)

| Before | After | Your text on iOS |
|:-:|:-:|:-:|
| ![Permissions of the app before](./screenshots/android-before.png) | ![Permissions of the app after](./screenshots/android-after.png) | ![iOS shows your own text](./screenshots/ios-text.png) |

---

## Scan your app

It works in any Expo project, even without installing the package:

```bash
npx @elberpg/ex-native-setup
```

It only reads; it does not change any file. It looks at your `app.json`, at the config plugin of every library (it runs each one in memory to see what it adds) and at the native code in `node_modules`. It tells you:

- **Which libraries add each permission.** Often several add the same one: the microphone comes from `expo-audio`, `expo-camera` and `expo-image-picker`, even if you never record.
- **Which text people will see on iPhone.** The final text of every permission, who wrote it, which ones it replaces and its translations in `locales`.
- **What overlaps.** Two libraries with different texts for the same permission, a plugin listed twice in `app.json`, or a permission that is both requested and removed.
- **Missing iOS texts.** iOS closes the app when it asks for a permission without one.
- **Libraries your code does not import** that still add permissions.
- **Background audio** you did not ask for, or set on one platform only.
- **Google Play forms** some permissions need.

Here `expo-camera` and `expo-image-picker` bring different texts for the camera. Only one reaches the iPhone:

![The final texts and an overlap between two libraries](./screenshots/texts.png)

It explains each one and gives you options to start from:

![What to review and the options to start from](./screenshots/review.png)

| Option | |
|---|---|
| `--json` | The result as JSON |
| `--strict` | Also fail when there is something to review |
| `--lang en\|es` | Language of the report (your system language by default) |

Exit code: `0` fine, `1` problems found, `2` the project could not be read. Use it in CI to notice when a new library brings a permission:

```bash
npx @elberpg/ex-native-setup --strict
```

---

## Config plugin

```bash
npm install @elberpg/ex-native-setup
```

Put it in `app.json` and turn on only what you need:

```json
{
  "expo": {
    "plugins": [
      ["@elberpg/ex-native-setup", {
        "backgroundAudio": true,
        "blockAudioCapture": true,
        "removePermissions": ["microphone", "overlay"],
        "permissionTexts": {
          "camera": "To take your profile photo."
        }
      }]
    ]
  }
}
```

These are native changes, so they need a new build (`npx expo run:android`, `npx expo run:ios` or EAS Build). **They do not apply in Expo Go or in an over-the-air update.**

| Option | Android | iOS |
|---|---|---|
| `backgroundAudio` | Foreground service permissions for media playback, and `WAKE_LOCK` | `audio` in `UIBackgroundModes` |
| `blockAudioCapture` | Other apps cannot record the audio your app plays (Android 10+) | – |
| `removePermissions` | Removes them, even if a library adds them | – |
| `permissionTexts` | – | The text of each permission |
| `scan` | One line with the result of the scan during `expo prebuild`. `true` by default | |

A misspelled name stops the build with the list of valid ones, instead of leaving the permission in your app.

### Names

`camera` · `microphone` · `location` · `backgroundLocation` · `photos` · `savePhotos` · `storage` · `contacts` · `calendar` · `reminders` · `motion` · `bluetooth` · `faceId` · `speech` · `tracking` · `notifications` · `phone` · `sms` · `overlay`

`removePermissions` also takes full names, such as `android.permission.READ_MEDIA_AUDIO`.

---

## Good to know

- **`removePermissions` is for Android only.** On iOS, taking out the text while a library still contains the code can get the app rejected or closed, so the text stays.
- **`backgroundAudio` declares; it does not play.** You still need a library such as `expo-audio` or `react-native-track-player`. `expo-audio` already turns it on by default.
- **`blockAudioCapture` is not DRM.** It stops screen recorders and other apps on the phone, not another device next to it. System apps may still capture.
- **If another plugin sets its own text**, the scan tells you. Remove it there, or put this plugin first in `plugins`.
- **Permissions inside Android dependencies that Gradle downloads** are only visible after a build, so the scan cannot list them. `removePermissions` does remove them.
- `permissionTexts` has one text per permission. To translate them, use [`locales`](https://docs.expo.dev/guides/localization/#translating-app-metadata) in `app.json`.

## Requirements

Expo SDK 54 or newer, and Node 20 or newer.

## License

MIT
