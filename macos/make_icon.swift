import Cocoa

func drawIconData(size: Int) -> Data? {
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: size,
        pixelsHigh: size,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else { return nil }

    let s = CGFloat(size)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let ctx = NSGraphicsContext.current!.cgContext
    let rect = CGRect(x: 0, y: 0, width: s, height: s)

    // macOS squircle margin
    let pad = s * 0.08
    let cardRect = rect.insetBy(dx: pad, dy: pad)
    let radius = cardRect.width * 0.225
    let path = CGPath(roundedRect: cardRect, cornerWidth: radius, cornerHeight: radius, transform: nil)
    ctx.addPath(path)
    ctx.clip()

    // Deep midnight-slate background gradient
    let bgColors = [
        NSColor(calibratedRed: 0.055, green: 0.105, blue: 0.185, alpha: 1.0).cgColor,
        NSColor(calibratedRed: 0.025, green: 0.048, blue: 0.095, alpha: 1.0).cgColor
    ] as CFArray
    let bgGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: bgColors, locations: [0, 1])!
    ctx.drawLinearGradient(bgGrad, start: CGPoint(x: 0, y: s), end: CGPoint(x: s, y: 0), options: [])

    // Luminous sky-blue ambient glow
    let glowColors = [
        NSColor(calibratedRed: 0.22, green: 0.74, blue: 0.97, alpha: 0.45).cgColor,
        NSColor(calibratedRed: 0.38, green: 0.65, blue: 0.98, alpha: 0.18).cgColor,
        NSColor.clear.cgColor
    ] as CFArray
    let glowGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: glowColors, locations: [0, 0.48, 1])!
    ctx.drawRadialGradient(
        glowGrad,
        startCenter: CGPoint(x: s * 0.36, y: s * 0.68),
        startRadius: 0,
        endCenter: CGPoint(x: s * 0.5, y: s * 0.5),
        endRadius: s * 0.54,
        options: []
    )

    // Subtle ice-blue inner border
    ctx.resetClip()
    ctx.addPath(path)
    ctx.setStrokeColor(NSColor(calibratedRed: 0.55, green: 0.85, blue: 1.0, alpha: 0.24).cgColor)
    ctx.setLineWidth(max(1.0, s * 0.012))
    ctx.strokePath()

    // Minimalist geometric equalizer / wave bars inside a subtle acoustic ring
    ctx.addPath(path)
    ctx.clip()

    let center = CGPoint(x: s * 0.5, y: s * 0.5)
    let ringR = s * 0.285
    ctx.setStrokeColor(NSColor(calibratedRed: 0.48, green: 0.82, blue: 0.98, alpha: 0.24).cgColor)
    ctx.setLineWidth(max(1.0, s * 0.014))
    ctx.strokeEllipse(in: CGRect(x: center.x - ringR, y: center.y - ringR, width: ringR * 2, height: ringR * 2))

    // 5 crisp geometric sound bars with ice-blue to sky-blue gradient
    let heights: [CGFloat] = [0.16, 0.28, 0.39, 0.24, 0.15]
    let barW = s * 0.044
    let gap = s * 0.032
    let totalW = CGFloat(heights.count) * barW + CGFloat(heights.count - 1) * gap
    let startX = center.x - totalW / 2

    let barColors = [
        NSColor(calibratedRed: 0.73, green: 0.90, blue: 0.99, alpha: 1.0).cgColor,
        NSColor(calibratedRed: 0.22, green: 0.74, blue: 0.97, alpha: 1.0).cgColor,
        NSColor(calibratedRed: 0.23, green: 0.51, blue: 0.96, alpha: 1.0).cgColor
    ] as CFArray
    let barGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: barColors, locations: [0, 0.5, 1])!

    for (i, hRatio) in heights.enumerated() {
        let bh = s * hRatio
        let bx = startX + CGFloat(i) * (barW + gap)
        let by = center.y - bh / 2
        let barRect = CGRect(x: bx, y: by, width: barW, height: bh)
        let barPath = CGPath(roundedRect: barRect, cornerWidth: barW / 2, cornerHeight: barW / 2, transform: nil)
        ctx.saveGState()
        ctx.addPath(barPath)
        ctx.clip()
        ctx.drawLinearGradient(barGrad, start: CGPoint(x: bx, y: by + bh), end: CGPoint(x: bx, y: by), options: [])
        ctx.restoreGState()
    }

    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])
}

let args = CommandLine.arguments
guard args.count >= 2 else { exit(1) }
let outDir = args[1]
let fm = FileManager.default
try? fm.createDirectory(atPath: outDir, withIntermediateDirectories: true)

let specs: [(String, Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]

for (name, px) in specs {
    if let png = drawIconData(size: px) {
        try? png.write(to: URL(fileURLWithPath: (outDir as NSString).appendingPathComponent(name)))
    }
}
