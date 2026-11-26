// The app's entry: the Android push task must be defined before anything else, as a push can start the app headless
import './src/notifications/androidPushTask.ts'
import 'expo-router/entry'
