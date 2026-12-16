package expo.modules.secondaryclick

import android.content.Context
import android.view.MotionEvent
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

// A right-click on its children, from a mouse on a tablet or a Chromebook. A mouse button press isn't a touch, so it
// comes through generic motion events, parents first, before React Native's touch handling sees the click. The gesture
// handler's taps and long presses only take the primary button, so the click doesn't also open the row.
class SecondaryClickView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onSecondaryClick by EventDispatcher<Unit>()

  override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_BUTTON_PRESS && event.actionButton == MotionEvent.BUTTON_SECONDARY) {
      onSecondaryClick(Unit)
      return true
    }
    return super.dispatchGenericMotionEvent(event)
  }
}
