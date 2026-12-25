/** A permission the way an app developer thinks about it, on both platforms. */
export interface CatalogEntry {
  /** Android permission names, without the `android.permission.` prefix. */
  android: string[];
  /** Info.plist keys that hold the text iOS shows. */
  ios: string[];
  label: { en: string; es: string };
  /** What the app does with it, to finish "If your app does not …". */
  use: { en: string; es: string };
  /** Shown in the report as something to review. */
  sensitive: boolean;
}

export const CATALOG = {
  camera: {
    android: ['CAMERA'],
    ios: ['NSCameraUsageDescription'],
    label: { en: 'Camera', es: 'Cámara' },
    use: { en: 'take photos or video', es: 'toma fotos o video' },
    sensitive: true,
  },
  microphone: {
    android: ['RECORD_AUDIO', 'FOREGROUND_SERVICE_MICROPHONE'],
    ios: ['NSMicrophoneUsageDescription'],
    label: { en: 'Microphone', es: 'Micrófono' },
    use: { en: 'record audio', es: 'graba audio' },
    sensitive: true,
  },
  location: {
    android: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'],
    ios: ['NSLocationWhenInUseUsageDescription'],
    label: { en: 'Location', es: 'Ubicación' },
    use: { en: 'use the location', es: 'usa la ubicación' },
    sensitive: true,
  },
  backgroundLocation: {
    android: ['ACCESS_BACKGROUND_LOCATION', 'FOREGROUND_SERVICE_LOCATION'],
    ios: ['NSLocationAlwaysAndWhenInUseUsageDescription', 'NSLocationAlwaysUsageDescription'],
    label: { en: 'Background location', es: 'Ubicación en segundo plano' },
    use: { en: 'use the location while closed', es: 'usa la ubicación estando cerrada' },
    sensitive: true,
  },
  photos: {
    android: ['READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_VISUAL_USER_SELECTED'],
    ios: ['NSPhotoLibraryUsageDescription'],
    label: { en: 'Photos', es: 'Fotos' },
    use: { en: 'read the whole photo library', es: 'lee toda la galería' },
    sensitive: true,
  },
  savePhotos: {
    android: [],
    ios: ['NSPhotoLibraryAddUsageDescription'],
    label: { en: 'Save photos', es: 'Guardar fotos' },
    use: { en: 'save photos', es: 'guarda fotos' },
    sensitive: true,
  },
  storage: {
    android: ['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'MANAGE_EXTERNAL_STORAGE'],
    ios: [],
    label: { en: 'Storage', es: 'Almacenamiento' },
    use: { en: 'read shared files', es: 'lee archivos compartidos' },
    sensitive: false,
  },
  contacts: {
    android: ['READ_CONTACTS', 'WRITE_CONTACTS', 'GET_ACCOUNTS'],
    ios: ['NSContactsUsageDescription'],
    label: { en: 'Contacts', es: 'Contactos' },
    use: { en: 'use the contacts', es: 'usa los contactos' },
    sensitive: true,
  },
  calendar: {
    android: ['READ_CALENDAR', 'WRITE_CALENDAR'],
    ios: ['NSCalendarsFullAccessUsageDescription', 'NSCalendarsUsageDescription'],
    label: { en: 'Calendar', es: 'Calendario' },
    use: { en: 'use the calendar', es: 'usa el calendario' },
    sensitive: true,
  },
  reminders: {
    android: [],
    ios: ['NSRemindersFullAccessUsageDescription', 'NSRemindersUsageDescription'],
    label: { en: 'Reminders', es: 'Recordatorios' },
    use: { en: 'use the reminders', es: 'usa los recordatorios' },
    sensitive: true,
  },
  motion: {
    android: ['ACTIVITY_RECOGNITION', 'BODY_SENSORS'],
    ios: ['NSMotionUsageDescription'],
    label: { en: 'Motion', es: 'Movimiento' },
    use: { en: 'count steps or activity', es: 'cuenta pasos o actividad' },
    sensitive: true,
  },
  bluetooth: {
    android: ['BLUETOOTH_SCAN', 'BLUETOOTH_CONNECT', 'BLUETOOTH_ADVERTISE'],
    ios: ['NSBluetoothAlwaysUsageDescription'],
    label: { en: 'Bluetooth', es: 'Bluetooth' },
    use: { en: 'use Bluetooth', es: 'usa Bluetooth' },
    sensitive: true,
  },
  faceId: {
    android: ['USE_BIOMETRIC', 'USE_FINGERPRINT'],
    ios: ['NSFaceIDUsageDescription'],
    label: { en: 'Face ID / fingerprint', es: 'Face ID / huella' },
    use: { en: 'use Face ID', es: 'usa Face ID' },
    sensitive: false,
  },
  speech: {
    android: [],
    ios: ['NSSpeechRecognitionUsageDescription'],
    label: { en: 'Speech recognition', es: 'Reconocimiento de voz' },
    use: { en: 'recognise speech', es: 'reconoce la voz' },
    sensitive: true,
  },
  tracking: {
    android: ['com.google.android.gms.permission.AD_ID'],
    ios: ['NSUserTrackingUsageDescription'],
    label: { en: 'Tracking', es: 'Rastreo' },
    use: { en: 'track for ads', es: 'rastrea para anuncios' },
    sensitive: true,
  },
  notifications: {
    android: ['POST_NOTIFICATIONS'],
    ios: [],
    label: { en: 'Notifications', es: 'Notificaciones' },
    use: { en: 'send notifications', es: 'manda notificaciones' },
    sensitive: false,
  },
  phone: {
    android: ['READ_PHONE_STATE', 'READ_PHONE_NUMBERS', 'CALL_PHONE', 'READ_CALL_LOG'],
    ios: [],
    label: { en: 'Phone', es: 'Teléfono' },
    use: { en: 'use the phone line', es: 'usa la línea del teléfono' },
    sensitive: true,
  },
  sms: {
    android: ['READ_SMS', 'SEND_SMS', 'RECEIVE_SMS'],
    ios: [],
    label: { en: 'SMS', es: 'SMS' },
    use: { en: 'read or send SMS', es: 'lee o manda SMS' },
    sensitive: true,
  },
  overlay: {
    android: ['SYSTEM_ALERT_WINDOW'],
    ios: [],
    label: { en: 'Draw over other apps', es: 'Mostrarse sobre otras apps' },
    use: { en: 'draw over other apps', es: 'se muestra sobre otras apps' },
    sensitive: true,
  },
} satisfies Record<string, CatalogEntry>;

export type PermissionName = keyof typeof CATALOG;

export const PERMISSION_NAMES = Object.keys(CATALOG) as PermissionName[];

/** Permissions that have a text on iOS, so they can be used in `permissionTexts`. */
export const TEXT_NAMES = PERMISSION_NAMES.filter(name => CATALOG[name].ios.length > 0);

/** Google Play asks for a form before publishing an app with one of these. */
export const PLAY_FORM = [
  'ACCESS_BACKGROUND_LOCATION',
  'READ_MEDIA_IMAGES',
  'READ_MEDIA_VIDEO',
  'MANAGE_EXTERNAL_STORAGE',
  'READ_CALL_LOG',
  'READ_SMS',
  'SEND_SMS',
  'RECEIVE_SMS',
  'QUERY_ALL_PACKAGES',
  'REQUEST_INSTALL_PACKAGES',
  'USE_EXACT_ALARM',
  'USE_FULL_SCREEN_INTENT',
].map(androidName);

export function isPlayForm(permission: string): boolean {
  // FOREGROUND_SERVICE solo no pide formulario; los que tienen tipo, sí.
  return PLAY_FORM.includes(permission) || /\.FOREGROUND_SERVICE_\w+$/.test(permission);
}

/** `CAMERA` → `android.permission.CAMERA`; full names are left as they are. */
export function androidName(permission: string): string {
  return permission.includes('.') ? permission : `android.permission.${permission}`;
}

export function shortName(permission: string): string {
  return permission.replace(/^android\.permission\./, '');
}

export function catalogNameOf(permission: string): PermissionName | undefined {
  return PERMISSION_NAMES.find(name =>
    CATALOG[name].android.some(android => androidName(android) === permission),
  );
}
