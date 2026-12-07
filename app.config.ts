import type { ConfigContext, ExpoConfig } from 'expo/config'

/**
 * Configuración de la app. La URL del API se fija al compilar (EXPO_PUBLIC_API_URL); en los
 * builds de desarrollo también se puede cambiar desde la pantalla de registro.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'POS Navidad',
  slug: 'pos-navidad-app',
  version: '0.1.0',
  scheme: 'posnavidad',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: 'dev.prude.posnavidad',
    supportsTablet: false,
  },
  android: {
    package: 'dev.prude.posnavidad',
    adaptiveIcon: {
      backgroundColor: '#1F7A4D',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    // La base local va cifrada con SQLCipher (§17.6); no funciona en Expo Go, solo en el dev build.
    ['expo-sqlite', { useSQLCipher: true }],
    // Sube los source maps en EAS Build si existen SENTRY_ORG, SENTRY_PROJECT y SENTRY_AUTH_TOKEN (secretos de EAS).
    '@sentry/react-native/expo',
    ['expo-camera', { cameraPermission: 'La cámara se usa para escanear códigos de barras, el QR de registro y los vales.', recordAudioAndroid: false }],
  ],
  experiments: { typedRoutes: true },
  owner: 'prudedev',
  extra: { eas: { projectId: '4e9417ac-efb5-42e2-ad6e-81b7861cf538' } },
})
