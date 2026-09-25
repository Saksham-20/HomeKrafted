/**
 * SVG markup for a QR code, for the digital ID card. `qrcode` is pure JS
 * (its `package.json#browser` field maps away the Node-only `fs`/canvas
 * paths this app never touches — only `lib/browser.js`'s SVG renderer runs
 * here), and `react-native-svg` — already a dependency for
 * `CountdownRing.tsx` — draws whatever markup comes back via `SvgXml`. No
 * native barcode/camera module needed for a code the app only ever
 * DISPLAYS, never scans.
 */
import QRCode from "qrcode";

export function renderQrSvg(value: string): Promise<string> {
  return QRCode.toString(value, { type: "svg", margin: 1, color: { dark: "#1c1c1c", light: "#00000000" } });
}
