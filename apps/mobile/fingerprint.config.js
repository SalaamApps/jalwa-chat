// The runtime version is a fingerprint of the native code, and an update only reaches builds with the same one. This
// keeps Expo's default (balanced) skips and adds package.json's scripts, which build nothing native here, so renaming
// a script doesn't cut every installed build off from updates
/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips: [
    'PackageJsonScriptsAll',
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'EasJson',
    'Easignore',
    'AutolinkingConfigPaths',
  ],
}
