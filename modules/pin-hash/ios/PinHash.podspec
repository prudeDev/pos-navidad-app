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

  # Argon2id va en Swift puro; optimizado incluso en Debug para que el PIN no tarde segundos.
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_OPTIMIZATION_LEVEL' => '-O' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
