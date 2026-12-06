Pod::Spec.new do |s|
  s.name = 'QuranAudioStream'
  s.version = '1.0.0'
  s.summary = 'Local mono PCM capture for Tilawah'
  s.homepage = 'https://github.com/YusufYacoobali/tarteel-comp'
  s.author = 'Tilawah'
  s.license = { :type => 'Private' }
  s.source = { :git => s.homepage }
  s.platform = :ios, '16.4'
  s.source_files = '*.swift'
  s.dependency 'ExpoModulesCore'
  s.static_framework = true
  s.swift_version = '5.9'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
