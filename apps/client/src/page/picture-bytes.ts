const uris = new WeakMap<Uint8Array, string>();

const chunk = 0x8000;

/** A JPEG's bytes as an address an image can show, made once for each file. */
export function dataUriOf(file: Uint8Array): string {
  const made = uris.get(file);
  if (made) return made;
  let binary = "";
  for (let at = 0; at < file.length; at += chunk) {
    binary += String.fromCharCode(...file.subarray(at, at + chunk));
  }
  const uri = `data:image/jpeg;base64,${btoa(binary)}`;
  uris.set(file, uri);
  return uri;
}
