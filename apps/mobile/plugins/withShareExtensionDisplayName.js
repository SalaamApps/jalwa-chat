// The share extension's Xcode target can't share the app's name, so expo-share-intent names it "Jalwa Share"; this
// sets the name the share sheet shows back to "Jalwa". Listed before expo-share-intent, as a later plugin's step of the
// same kind runs first, so this runs once that plugin has written the file.
const fs = require('node:fs')
const path = require('node:path')

const { withXcodeProject } = require('expo/config-plugins')
const plist = require('@expo/plist').default

module.exports = (config, { target, displayName }) =>
  // The Xcode project step, where expo-share-intent writes the file
  withXcodeProject(config, (modConfig) => {
    const file = path.join(modConfig.modRequest.platformProjectRoot, target, 'ShareExtension-Info.plist')
    const info = plist.parse(fs.readFileSync(file, 'utf8'))
    fs.writeFileSync(file, plist.build({ ...info, CFBundleDisplayName: displayName }))
    return modConfig
  })
