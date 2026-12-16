Pod::Spec.new do |s|
  s.name           = 'SecondaryClick'
  s.version        = '1.0.0'
  s.summary        = 'Tells a view about a right-click'
  s.author         = 'Jalwa'
  s.homepage       = 'https://jalwachat.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
