import SwiftUI
import UIKit
import WebKit

/// The iOS build shows the same petrosub web UI as the web and Android builds.
///
/// The page is served from a stable custom origin (`petrosub://localhost`) so
/// `localStorage` keeps the setup between launches, and every file ships inside
/// the app so it opens without a network. Only the translation and voice requests
/// need the network, exactly as they do in a browser.
struct ContentView: UIViewRepresentable {
  func makeUIView(context: Context) -> WKWebView {
    let configuration = WKWebViewConfiguration()
    configuration.setURLSchemeHandler(
      WebBundleSchemeHandler(),
      forURLScheme: WebBundleSchemeHandler.scheme
    )

    let webView = WKWebView(frame: .zero, configuration: configuration)
    webView.isOpaque = false
    // The void black of the page, so a launch never flashes another colour.
    webView.backgroundColor = UIColor(red: 0.031, green: 0.035, blue: 0.043, alpha: 1)
    webView.scrollView.backgroundColor = webView.backgroundColor
    webView.scrollView.contentInsetAdjustmentBehavior = .never
    webView.scrollView.bounces = false
    webView.allowsBackForwardNavigationGestures = false
    webView.load(URLRequest(url: WebBundleSchemeHandler.startURL))
    return webView
  }

  func updateUIView(_ webView: WKWebView, context: Context) {}
}

/// Serves the web UI for the custom scheme, with the MIME types a module script
/// and a stylesheet need.
final class WebBundleSchemeHandler: NSObject, WKURLSchemeHandler {
  static let scheme = "petrosub"
  static let host = "localhost"
  static let startURL = URL(string: "\(scheme)://\(host)/index.html")!

  /// Where the page is: the `www` folder the Xcode project copies in, or the
  /// bundle's own root when xtool packed the same files there (`xtool.yml`).
  static var webRoot: URL? {
    if let www = Bundle.main.url(forResource: "www", withExtension: nil) { return www }
    guard Bundle.main.url(forResource: "index.html", withExtension: nil) != nil else { return nil }
    return Bundle.main.bundleURL
  }

  func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
    guard let url = urlSchemeTask.request.url else {
      urlSchemeTask.didFailWithError(URLError(.badURL))
      return
    }
    let relative = url.path == "/" || url.path.isEmpty ? "index.html" : String(url.path.dropFirst())
    guard
      let root = Self.webRoot,
      let data = try? Data(contentsOf: root.appendingPathComponent(relative))
    else {
      urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
      return
    }

    let response = URLResponse(
      url: url,
      mimeType: Self.mimeType(for: (relative as NSString).pathExtension),
      expectedContentLength: data.count,
      textEncodingName: "utf-8"
    )
    urlSchemeTask.didReceive(response)
    urlSchemeTask.didReceive(data)
    urlSchemeTask.didFinish()
  }

  func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

  private static func mimeType(for pathExtension: String) -> String {
    switch pathExtension.lowercased() {
    case "html": return "text/html"
    case "css": return "text/css"
    case "js": return "text/javascript"
    case "json", "webmanifest": return "application/manifest+json"
    case "png": return "image/png"
    case "svg": return "image/svg+xml"
    default: return "application/octet-stream"
    }
  }
}
