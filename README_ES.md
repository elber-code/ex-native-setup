# @elberpg/ex-native-setup

Permisos nativos en Expo, sin sorpresas: **mira qué librería agrega cada uno**, quita los que no usas, escribe los textos que muestra iPhone y activa el audio en segundo plano.  
Un escáner y un config plugin. No agrega nada a tu JavaScript.

[![npm version](https://img.shields.io/npm/v/@elberpg/ex-native-setup.svg)](https://www.npmjs.com/package/@elberpg/ex-native-setup)
[![license](https://img.shields.io/npm/l/@elberpg/ex-native-setup.svg)](./LICENSE)
[![platform](https://img.shields.io/badge/platform-Expo-blue.svg)](https://expo.dev)

> **English docs:** [README.md](./README.md)

---

## Vista previa

![El escaneo muestra cada permiso y las librerías que lo agregan](./screenshots/scan-es.png)

| Antes | Después | Tu texto en iPhone |
|:-:|:-:|:-:|
| ![Permisos de la app antes](./screenshots/android-before.png) | ![Permisos de la app después](./screenshots/android-after.png) | ![iPhone muestra tu texto](./screenshots/ios-text.png) |

---

## Escanea tu app

Funciona en cualquier proyecto de Expo, incluso sin instalar el paquete:

```bash
npx @elberpg/ex-native-setup
```

El reporte sale en inglés. Para verlo en español, como en estas capturas, agrega `--lang es`.

Solo lee, no cambia ningún archivo. Revisa tu `app.json`, el config plugin de cada librería (los ejecuta en memoria para ver qué agregan) y el código nativo de `node_modules`. Te dice:

- **Qué librerías agregan cada permiso.** Es común que varias agreguen el mismo: el micrófono llega por `expo-audio`, `expo-camera` y `expo-image-picker`, aunque nunca grabes.
- **Qué texto verá la gente en iPhone.** El texto final de cada permiso, quién lo puso, a cuáles reemplaza y sus traducciones de `locales`.
- **Lo que se empalma.** Dos librerías con textos distintos para el mismo permiso, un plugin repetido en `app.json`, o un permiso que se pide y se quita a la vez.
- **Textos de iPhone que faltan.** iOS cierra la app al pedir un permiso sin texto.
- **Librerías que tu código no importa** y aun así agregan permisos.
- **Audio en segundo plano** que no pediste, o que quedó solo en una plataforma.
- **Formularios de Google Play** que piden algunos permisos.

Aquí `expo-camera` y `expo-image-picker` traen textos distintos para la cámara. Solo uno llega al iPhone:

![Los textos finales y un empalme entre dos librerías](./screenshots/texts-es.png)

Te explica cada punto y te da opciones para empezar:

![Lo que hay por revisar y las opciones para empezar](./screenshots/review-es.png)

| Opción | |
|---|---|
| `--json` | El resultado en JSON |
| `--strict` | También falla cuando hay algo por revisar |
| `--lang en\|es` | Idioma del reporte (por defecto, inglés) |

Código de salida: `0` bien, `1` hay problemas, `2` no se pudo leer el proyecto. Úsalo en CI para enterarte cuando una librería nueva trae un permiso:

```bash
npx @elberpg/ex-native-setup --strict
```

---

## Config plugin

```bash
npm install @elberpg/ex-native-setup
```

Ponlo en `app.json` y activa solo lo que necesitas:

```json
{
  "expo": {
    "plugins": [
      ["@elberpg/ex-native-setup", {
        "backgroundAudio": true,
        "blockAudioCapture": true,
        "removePermissions": ["microphone", "overlay"],
        "permissionTexts": {
          "camera": "Para tomar tu foto de perfil."
        }
      }]
    ]
  }
}
```

Son cambios nativos, así que necesitan una compilación nueva (`npx expo run:android`, `npx expo run:ios` o EAS Build). **No aplican en Expo Go ni en una actualización por internet (OTA).**

| Opción | Android | iPhone |
|---|---|---|
| `backgroundAudio` | Permisos del servicio de reproducción y `WAKE_LOCK` | `audio` en `UIBackgroundModes` |
| `blockAudioCapture` | Otras apps no pueden grabar el audio que reproduce la tuya (Android 10+) | – |
| `removePermissions` | Los quita, aunque una librería los agregue | – |
| `permissionTexts` | – | El texto de cada permiso |
| `scan` | Una línea con el resultado del escaneo durante `expo prebuild`. `true` por defecto | |

Un nombre mal escrito detiene la compilación y te muestra los válidos, en lugar de dejar el permiso en tu app.

### Nombres

`camera` · `microphone` · `location` · `backgroundLocation` · `photos` · `savePhotos` · `storage` · `contacts` · `calendar` · `reminders` · `motion` · `bluetooth` · `faceId` · `speech` · `tracking` · `notifications` · `phone` · `sms` · `overlay`

`removePermissions` también acepta nombres completos, como `android.permission.READ_MEDIA_AUDIO`.

---

## Para tener en cuenta

- **`removePermissions` es solo para Android.** En iPhone, quitar el texto cuando una librería todavía trae el código puede hacer que rechacen o se cierre la app, así que el texto se queda.
- **`backgroundAudio` declara, no reproduce.** Sigues necesitando una librería como `expo-audio` o `react-native-track-player`. `expo-audio` ya lo activa por defecto.
- **`blockAudioCapture` no es DRM.** Frena a los grabadores de pantalla y a otras apps del teléfono, no a otro aparato que esté al lado. Las apps del sistema sí podrían capturar.
- **Si otro plugin pone su propio texto**, el escaneo te avisa. Quítalo de ahí o pon este plugin primero en `plugins`.
- **Los permisos que vienen dentro de dependencias de Android que descarga Gradle** solo se ven al compilar, así que el escaneo no los lista. `removePermissions` sí los quita.
- `permissionTexts` lleva un texto por permiso. Para traducirlos, usa [`locales`](https://docs.expo.dev/guides/localization/#translating-app-metadata) en `app.json`.

## Requisitos

Expo SDK 54 o más nuevo, y Node 20 o más nuevo.

## Licencia

MIT
