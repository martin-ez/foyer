Pod::Spec.new do |s|
  s.name           = 'FoyerDocuments'
  s.version        = '1.0.0'
  s.summary        = 'What the documents of Foyer need of the iPad'
  s.description    = 'Moves views off the main thread, as a browser moves elements, sends their touches as pointers, finds where words lie, takes what is typed over them, hears a keyboard and shows pictures made pixel by pixel.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  s.source_files = "**/*.{h,m,mm,swift}"
end
