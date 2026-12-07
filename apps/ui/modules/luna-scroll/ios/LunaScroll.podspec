Pod::Spec.new do |s|
  s.name           = 'LunaScroll'
  s.version        = '0.1.0'
  s.summary        = 'Scroll view corrections for Luna'
  s.description    = 'Scroll view corrections for Luna'
  s.license        = 'Apache-2.0'
  s.author         = 'Luna'
  s.homepage       = 'https://luna.sh'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :path => '.' }
  s.static_framework = true

  s.source_files = "**/*.{h,mm}"

  install_modules_dependencies(s)
end
