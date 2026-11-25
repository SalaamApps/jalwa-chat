// React Native 0.88 always runs the New Architecture and no longer sets this, but react-native-audio-worklets'
// podspec still checks for it. Remove once that podspec stops asking.
const { withPodfile } = require('expo/config-plugins')

const FLAG = "ENV['RCT_NEW_ARCH_ENABLED'] = '1'"

module.exports = (config) =>
  withPodfile(config, (podfile) => {
    if (!podfile.modResults.contents.includes(FLAG)) {
      podfile.modResults.contents = `${FLAG}\n${podfile.modResults.contents}`
    }
    return podfile
  })
