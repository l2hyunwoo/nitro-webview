import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { NitroWebView } from '@nitro-webview/react-native'

export default function App() {
  const [status, setStatus] = useState('loading')
  return (
    <View style={styles.root}>
      <Text style={styles.status}>{status}</Text>
      <NitroWebView
        style={styles.webview}
        source={{ uri: 'https://example.com/' }}
        onLoad={event => setStatus(`loaded ${event.nativeEvent.url}`)}
        onError={event => setStatus(`error ${event.nativeEvent.description}`)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 60 },
  status: { textAlign: 'center', padding: 8 },
  webview: { flex: 1 },
})
