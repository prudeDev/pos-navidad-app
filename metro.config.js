const { getSentryExpoConfig } = require('@sentry/react-native/metro')
const { withNativeWind } = require('nativewind/metro')

// Igual que getDefaultConfig de Expo, más los ids de depuración para los source maps de Sentry.
const config = getSentryExpoConfig(__dirname)
config.resolver.sourceExts.push('sql')

module.exports = withNativeWind(config, { input: './global.css' })
