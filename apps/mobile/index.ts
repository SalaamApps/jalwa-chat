// The app's entry: the Android push task must be defined before anything else, as a push can start the app headless.
// uuid, which makes ids for local writes and replies from a notification, and the database keys need
// crypto.getRandomValues, which Hermes lacks
import 'react-native-get-random-values'
import './src/notifications/androidPushTask.ts'
import 'expo-router/entry'
