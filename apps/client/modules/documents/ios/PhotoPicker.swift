import ExpoModulesCore
import PhotosUI
import UniformTypeIdentifiers

/// The photos someone picked with the iPad's own picker, each kept until it's read. The picker needs no
/// permission, as Foyer only gets the photos they pick.
@MainActor
final class PhotoPicker: NSObject, PHPickerViewControllerDelegate,
  UIAdaptivePresentationControllerDelegate
{
  private var picked: (([[String: String]]) -> Void)?
  private var photos: [String: NSItemProvider] = [:]

  /// Opens the picker over a screen, and gives the keys and names of the photos picked, in the order
  /// they were picked in, or none.
  func pick(over screen: UIViewController, picked: @escaping ([[String: String]]) -> Void) {
    answer([])
    self.picked = picked
    var options = PHPickerConfiguration()
    options.filter = .images
    options.selectionLimit = 0
    options.selection = .ordered
    options.preferredAssetRepresentationMode = .current
    let picker = PHPickerViewController(configuration: options)
    picker.delegate = self
    screen.present(picker, animated: true)
    picker.presentationController?.delegate = self
  }

  /// Gives a picked photo's file, from iCloud when it isn't on the iPad, and lets go of the photo. The
  /// picker only offers pictures, so one that gives an error in place of its file couldn't be
  /// downloaded. Without a connection, that error can take minutes to come.
  func read(_ key: String, read: @escaping @Sendable (Data?, (any Error)?) -> Void) {
    guard let photo = photos.removeValue(forKey: key) else { return read(nil, nil) }
    photo.loadDataRepresentation(for: .image) { file, error in read(file, error) }
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    answer(results.map(\.itemProvider))
  }

  func presentationControllerDidDismiss(_: UIPresentationController) {
    answer([])
  }

  private func answer(_ found: [NSItemProvider]) {
    guard let picked else { return }
    self.picked = nil
    let keyed = found.map { (key: UUID().uuidString, photo: $0) }
    photos = Dictionary(uniqueKeysWithValues: keyed.map { ($0.key, $0.photo) })
    picked(keyed.map { ["key": $0.key, "name": $0.photo.suggestedName ?? "Photo"] })
  }
}
