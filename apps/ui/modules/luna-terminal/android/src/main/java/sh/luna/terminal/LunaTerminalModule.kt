package sh.luna.terminal

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LunaTerminalModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LunaTerminal")

    View(LunaTerminalView::class) {
      Events("onCellMetrics")

      Prop("frame") { view: LunaTerminalView, frame: TerminalFrameRecord -> view.setFrame(frame) }
      Prop("theme") { view: LunaTerminalView, theme: TerminalThemeRecord -> view.setTheme(theme) }
      Prop("fontFamily") { view: LunaTerminalView, family: String -> view.setFontFamily(family) }
      Prop("fontSize") { view: LunaTerminalView, size: Double -> view.setFontSize(size) }
      Prop("customGlyphs") { view: LunaTerminalView, glyphs: List<TerminalCustomGlyphRecord> ->
        view.setCustomGlyphs(glyphs)
      }

      OnViewDidUpdateProps { view: LunaTerminalView -> view.commit() }
    }

    View(LunaTerminalInputView::class) {
      Events("onTerminalInput", "onTerminalKey", "onFocusChange")

      AsyncFunction("focusInput") { view: LunaTerminalInputView -> view.focusInput() }
      AsyncFunction("showKeyboard") { view: LunaTerminalInputView -> view.showKeyboard() }
      AsyncFunction("blurInput") { view: LunaTerminalInputView -> view.blurInput() }
    }
  }
}
