package expo.modules.secondaryclick

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SecondaryClickModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SecondaryClick")

    View(SecondaryClickView::class) {
      Events("onSecondaryClick")
    }
  }
}
