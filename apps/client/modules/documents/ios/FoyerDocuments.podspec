Pod::Spec.new do |s|
  s.name           = 'FoyerDocuments'
  s.version        = '1.0.0'
  s.summary        = 'What the documents of Foyer need of the iPad'
  s.description    = 'Moves views off the main thread and copies them, as a browser moves and copies elements, sends their touches as pointers, finds where words lie, takes what is typed over them, hears a keyboard, picks photos, paints watercolours on the GPU, keeps clear of the controls of a window and tells when the iPad is on no network.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  s.source_files = "**/*.{h,m,mm,swift}"
end
