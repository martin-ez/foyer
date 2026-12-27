Pod::Spec.new do |s|
  s.name           = 'FoyerDocuments'
  s.version        = '1.0.0'
  s.summary        = 'What the documents of Foyer need of the iPad'
  s.description    = 'Finds where words lie, takes what is typed over them, moves views off the main thread and copies them, as a browser moves and copies elements, sends their touches as pointers and picks photos. Only on the iPad, it hears a keyboard and keeps clear of the controls of a window.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  s.source_files = "**/*.{h,m,mm,swift}"
end
