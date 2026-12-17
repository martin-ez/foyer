# How does handwriting become typed text in a field?
Decided in #583, #768

**Applies when:** changing how the Apple Pencil writes in a field, such as the capture's line, a space's name or a line of a space's list, or how what's written there is read.

**Answer:**
- On an iPad that reads handwriting on the device in the language it's set to, as iPadOS 27 does, Foyer reads it itself, with Apple's recognizer in PencilKit (`PKStrokeRecognizer`). iOS's own handwriting in text fields (Scribble) is off in Foyer's fields there, and with it its editing gestures, such as scratching out a word.
- The Pencil writes over the field in black. Each word is read once the next is started or the Pencil rests. Its ink fades as its typed letters appear where it was and settle on the line. A word that can't be read stays as ink, underlined in red, until a finger taps the field to type instead.
- Fingers still tap a field and type in it as before.
- Each typed line of a space's list, and of a task's or an event's document, takes handwriting as a field does: words written on a line are typed into it, after its words, wherever the caret is. Words written on a section's New task line, or under a list's last line, make a task there. Nothing new is stored, and the Pencil never leaves ink in a list.
- Writing under the last line of a task's or an event's document isn't built yet: #846.
- On an iPad that can't read handwriting on the device, fields take handwriting as iOS does.
- Handwriting is read on the device: nothing written leaves it, and reading needs no connection.

**Why:** the design draws handwriting in a field fading into typed text word by word, at Foyer's own pace, and keeping a word it can't read. Scribble draws, fades and times its ink its own way, which UIKit gives no way to change, and drops what it can't read. iPadOS 27 gave apps a recognizer of their own, on the device, without a library from anyone else. A list's lines are typed in place, as fields are, so the Pencil writes on them as in any field, with nothing more to store.

**Rejected:**
- Keeping iOS's Scribble in fields: it can't look or behave as the design draws it.
- Google's ML Kit Digital Ink: a library from another company, which downloads its models from Google, for no gain once Apple's recognizer is there.
- Ink left as ink beside a list's lines: a list has no page, so its ink would need storing of its own.
