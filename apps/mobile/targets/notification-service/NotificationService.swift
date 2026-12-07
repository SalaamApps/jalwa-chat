import UserNotifications

/// Runs for every push before iOS shows it. It can't open the accounts' encrypted databases, so it reads what it needs
/// from the app's files in the shared App Group: it adds the push's room to its account's unread rooms in
/// push-state.json and sets the icon's number to every account's total. Pushes carry no text, so it fetches it from the
/// backend, at the address and with the install's id the app keeps in api.json, which also says the push arrived. An account in
/// locked-accounts.json, which only the app writes, keeps the push's own "New message"; any other shows the text and
/// offers Reply and Mark read.
class NotificationService: UNNotificationServiceExtension {
  private static let appGroup = "group.com.jalwachat.ios"
  // Gives up well inside iOS's 30 seconds, and the notification then shows without the text
  private static let backend: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForResource = 8
    return URLSession(configuration: configuration)
  }()

  // What iOS shows if time runs out first
  private var edited: UNMutableNotificationContent?
  private var handler: ((UNNotificationContent) -> Void)?
  private let lock = NSLock()

  /// Shows the notification once, whichever of the text and iOS's deadline comes first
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
    let isLocked = userId.map(locked.contains) ?? false
    // A reminder the person set offers Snooze and Mark as done, anything else Reply and Mark read. Keep in step with
    // categoryOf in src/notifications/pushActions.ts
    let category = content.userInfo["kind"] as? String == "reminder" ? "reminder" : "message"
    if !isLocked { content.categoryIdentifier = category }
    edited = content
    handler = contentHandler
    fetchText(content.userInfo, folder: folder) { text in
      if let text, !isLocked {
        content.title = text.title
        content.body = text.body
      }
      self.finish()
    }
  }

  private struct Text: Decodable {
    let title: String
    let body: String
  }

  /// Posts the push's signed receipt, which the backend answers with the text, or with nothing for a message deleted
  /// since or that the person can no longer read
  private func fetchText(_ info: [AnyHashable: Any], folder: URL, then done: @escaping (Text?) -> Void) {
    let api =
      (try? Data(contentsOf: folder.appendingPathComponent("api.json")))
      .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: String] }
    guard
      let api, let installId = api["installId"], let url = URL(string: "\(api["url"] ?? "")/push/receipts"),
      let userId = info["userId"], let messageId = info["messageId"], let kind = info["kind"],
      let receipt = info["receipt"],
      let body = try? JSONSerialization.data(withJSONObject: [
        "userId": userId, "installId": installId, "messageId": messageId, "kind": kind, "receipt": receipt,
      ])
    else {
      done(nil)
      return
    }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = body
    Self.backend.dataTask(with: request) { data, _, _ in
      done(data.flatMap { try? JSONDecoder().decode(Text.self, from: $0) })
    }.resume()
  }
}
