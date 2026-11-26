/**
 * The notification service extension: counts a push's room on the app's icon and hides a locked account's text,
 * from the app's push state in the shared App Group (docs/architecture/mobile/notifications.md).
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = (config) => ({
  type: 'notification-service',
  deploymentTarget: '16.4',
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
})
