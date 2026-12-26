import type {
  HtmlSource,
  UriSource,
  WebViewSource,
} from './specs/NitroWebView.nitro'

export function isUriSource(source: WebViewSource): source is UriSource {
  return (
    typeof (source as Partial<UriSource>).uri === 'string' &&
    (source as Partial<UriSource>).uri !== ''
  )
}

export function isHtmlSource(source: WebViewSource): source is HtmlSource {
  return typeof (source as Partial<HtmlSource>).html === 'string'
}
