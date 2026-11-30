import UserNotifications

/// Runs for every push before iOS shows it. It can't open the accounts' encrypted databases, so it reads what it needs
/// from the app's files in the shared App Group: it adds the push's room to its account's unread rooms in
/// push-state.json, sets the icon's number to every account's total, and shows only "New message" for an account in
/// locked-accounts.json, which only the app writes. It also tells the backend the push arrived, for the sender's two
/// ticks, at the address the app keeps in api.json, and offers Reply and Mark read on any account that isn't locked.
class NotificationService: UNNotificationServiceExtension {
  private static let appGroup = "group.chat.jalwa.app"
  // The receipt gives up well inside iOS's 30 seconds, and the notification shows either way
  private static let receipts: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForResource = 8
    return URLSession(configuration: configuration)
  }()

  // What iOS shows if time runs out first: the edited content, so a locked account's text stays hidden
  private var edited: UNMutableNotificationContent?
  private var handler: ((UNNotificationContent) -> Void)?
  private let lock = NSLock()

  /// Shows the notification once, whichever of the receipt and iOS's deadline comes first
  private func finish() {
    lock.lock()
    let (handler, edited) = (self.handler, self.edited)
    self.handler = nil
    lock.unlock()
    if let handler, let edited { handler(edited) }
  }

  override func serviceExtensionTimeWillExpire() {
    finish()
  }

  override func didReceive(
    _ request: UNNotificationRequest,
    withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
  ) {
    guard
      let content = request.content.mutableCopy() as? UNMutableNotificationContent,
      let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)
    else {
      contentHandler(request.content)
      return
    }

    let userId = content.userInfo["userId"] as? String
    let roomId = content.userInfo["roomId"] as? String
    let stateURL = folder.appendingPathComponent("push-state.json")
    let state =
      (try? Data(contentsOf: stateURL)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    var unread = state?["unreadRoomIds"] as? [String: [String]] ?? [:]

    // Only for an account the app has opened: one signed out may still get pushes until its session ends
    if let userId, let roomId, let roomIds = unread[userId], !roomIds.contains(roomId) {
      unread[userId] = roomIds + [roomId]
      if let data = try? JSONSerialization.data(withJSONObject: ["unreadRoomIds": unread]) {
        try? data.write(to: stateURL, options: .atomic)
      }
    }
    content.badge = NSNumber(value: unread.values.reduce(0) { $0 + $1.count })

    let locked =
      (try? Data(contentsOf: folder.appendingPathComponent("locked-accounts.json")))
      .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String] } ?? []
    if let userId, locked.contains(userId) {
      content.title = "Jalwa"
      content.subtitle = ""
      content.body = "New message"
    } else {
      content.categoryIdentifier = "message"
    }
    edited = content
    handler = contentHandler
    postReceipt(content.userInfo, folder: folder) { self.finish() }
  }

  /// Posts the push's signed receipt, then shows the notification either way. Reminders carry none.
  private func postReceipt(_ info: [AnyHashable: Any], folder: URL, then done: @escaping () -> Void) {
    let api =
      (try? Data(contentsOf: folder.appendingPathComponent("api.json")))
      .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: String] }?["url"]
    guard
      let api, let url = URL(string: "\(api)/push/receipts"),
      let userId = info["userId"], let roomId = info["roomId"], let seq = info["seq"], let receipt = info["receipt"],
      let body = try? JSONSerialization.data(withJSONObject: [
        "userId": userId, "roomId": roomId, "seq": seq, "receipt": receipt,
      ])
    else {
      done()
      return
    }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = body
    Self.receipts.dataTask(with: request) { _, _, _ in done() }.resume()
  }
}
