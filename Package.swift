// swift-tools-version: 6.0
import PackageDescription

/**
 The same iOS app, built with xtool instead of Xcode.

 `ios/petrosub` holds the app's one copy of its Swift sources: the Xcode project
 compiles them as its target, and this package exposes them as a library product
 that xtool bundles into an app. `xtool.yml` names the bundle id, the web UI files
 and the plist xtool merges over the one it generates, so nothing is duplicated.
 */
let package = Package(
    name: "petrosub",
    platforms: [
        .iOS("16.0"),
    ],
    products: [
        // xtool packs exactly one library product: the app itself.
        .library(
            name: "petrosub",
            targets: ["petrosub"]
        ),
    ],
    targets: [
        .target(
            name: "petrosub",
            path: "ios/petrosub",
            // The Xcode project's plists are build settings, not Swift sources.
            exclude: ["Info.plist", "Info-xtool.plist"]
        ),
    ]
)
