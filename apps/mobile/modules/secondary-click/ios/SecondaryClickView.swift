import ExpoModulesCore
import UIKit

// A right-click, or a two-finger click on a trackpad, on its children: from a mouse on an iPad, and in the app on a
// Mac. UIKit only reports the button with UIApplicationSupportsIndirectInputEvents in Info.plist.
final class SecondaryClickView: ExpoView, UIGestureRecognizerDelegate {
  let onSecondaryClick = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let click = UITapGestureRecognizer(target: self, action: #selector(handleClick))
    click.buttonMaskRequired = .secondary
    // Leaves the touch to React Native and the gesture handler, which never see this button anyway
    click.cancelsTouchesInView = false
    click.delegate = self
    addGestureRecognizer(click)
  }

  @objc private func handleClick() {
    onSecondaryClick()
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    true
  }

  // buttonMaskRequired holds back only a mouse's other buttons: a finger's tap has no buttons and would still count
  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    touch.type == .indirectPointer
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive event: UIEvent) -> Bool {
    event.buttonMask.contains(.secondary)
  }
}
