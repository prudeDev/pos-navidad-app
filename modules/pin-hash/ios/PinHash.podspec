Pod::Spec.new do |s|
  s.name           = 'PinHash'
  s.version        = '1.0.0'
  s.summary        = 'Argon2id para verificar el PIN sin conexión'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'prudeDev'
  s.homepage       = 'https://github.com/prudeDev/pos-navidad-app'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # libsodium: Argon2id nativo (crypto_pwhash), el mismo algoritmo que BouncyCastle en Android.
  s.dependency 'Sodium', '~> 0.9.1'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  # El pod Sodium trae libsodium.a en un xcframework pero, con pods estáticos, no lo enlaza a la app.
  s.user_target_xcconfig = { 'OTHER_LDFLAGS' => '$(inherited) -lsodium' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
