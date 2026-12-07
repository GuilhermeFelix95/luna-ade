import ExpoModulesCore

public class LunaTerminalModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LunaTerminal")

    View(LunaTerminalView.self) {
      Events("onCellMetrics")

      Prop("frame") { (view: LunaTerminalView, frame: TerminalFrameRecord) in view.setFrame(frame) }
      Prop("theme") { (view: LunaTerminalView, theme: TerminalThemeRecord) in view.setTheme(theme) }
      Prop("fontFamily") { (view: LunaTerminalView, family: String) in view.setFontFamily(family) }
      Prop("fontSize") { (view: LunaTerminalView, size: Double) in view.setFontSize(size) }
      Prop("customGlyphs") { (view: LunaTerminalView, glyphs: [TerminalCustomGlyphRecord]) in
        view.setCustomGlyphs(glyphs)
      }

      OnViewDidUpdateProps { (view: LunaTerminalView) in view.commit() }
    }
  }
}
