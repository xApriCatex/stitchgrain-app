// Stitchgrain's cut-out: the main subject of one photo the person chose. Runs on the phone; nothing leaves it.
import CoreImage
import ExpoModulesCore
import UIKit
import Vision

public class CutOutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CutOut")

    // Expo runs this off the main thread. A thrown error reaches JS, which keeps the background.
    AsyncFunction("subject") { (uri: URL) -> String? in
      guard #available(iOS 17.0, *) else { return nil }
      let handler = VNImageRequestHandler(url: uri)
      let request = VNGenerateForegroundInstanceMaskRequest()
      try handler.perform([request])
      guard let found = request.results?.first, !found.allInstances.isEmpty else { return nil }
      let mask = CIImage(cvPixelBuffer: try found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler))
      let grey = CGColorSpaceCreateDeviceGray()
      guard let cg = CIContext().createCGImage(mask, from: mask.extent, format: .L8, colorSpace: grey) else { return nil }
      return UIImage(cgImage: cg).pngData()?.base64EncodedString()
    }
  }
}
