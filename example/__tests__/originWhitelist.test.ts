import { originMatches } from 'nitro-webview/src/originWhitelist'

const { URL: ReactNativeURL } = jest.requireActual(
  'react-native/Libraries/Blob/URL'
)

// Node's URL hides differences from the URL that React Native installs in apps.
const nodeURL = globalThis.URL
beforeAll(() => {
  globalThis.URL = ReactNativeURL
})
afterAll(() => {
  globalThis.URL = nodeURL
})

test.each([
  ['https://evil.com/@api.example.com', false],
  ['https://evil.com/?next=@api.example.com', false],
  ['https://evil.com/#@api.example.com', false],
  ['https://api.example.com/', true],
  ['https://api.example.com/@evil.com', true],
  ['https://api.example.com/?t=a:99', true],
])('checks the real host of %s with the React Native URL', (url, expected) => {
  expect(originMatches(url, ['https://*.example.com'])).toBe(expected)
})
