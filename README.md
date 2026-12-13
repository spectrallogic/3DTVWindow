# 3DTVWindow

A virtual window for a big TV. The view is an off-axis 3D frustum, so hills, a fireplace, or a Gaussian splat stay glued to the glass while the world behind it shifts like a real opening.

It is aimed at an **85-inch 16:9** set (about **188 × 106 cm**). The diagonal is a setting, so other sizes work too.

## Mirror from a phone (no laptop)

Open the GitHub Pages site on the phone:

**https://spectrallogic.github.io/3DTVWindow/**

That address is already HTTPS, so the camera works with no certificate warning and no local server.

1. Prop the phone **landscape** at the **bottom-center** of the TV, front camera facing you.
2. Mirror the phone to the Roku TV (AirPlay, Miracast, or the Roku screen cast).
3. Tap **Start Virtual Window**. That gesture asks for the camera, fullscreen, and a screen wake lock so the phone does not dim.
4. After a few seconds the controls hide. The TV shows only the window. Tap the picture to bring the bar back.

The bar switches Grassy Hills, Cozy Fireplace, and the Spark splat garden, loads a `.ply`, `.spz`, `.splat`, or `.ksplat`, flips mirror-X, rotates the camera if the feed is sideways, and sets smoothness, range zoom, parallax, TV size, and camera mount. Start also tries to lock the phone to landscape so the mirror fills the 16:9 TV. From the couch, Auto range zooms in on a small face, and the bar shows lock plus distance while it is open. If you deny the camera, drag on the picture (or use the mouse and WASD) to preview the parallax.

The same page is the local default at `/`. These also select a mode without a server rewrite:

- `?mode=mirror` or `#mirror`
- `?mode=tv` or `#tv`
- `?mode=phone` or `#phone`

## Two devices on the same Wi-Fi

You need Node 20 or newer on the computer that will drive the TV. The phone and that computer must be on the same Wi-Fi. Guest networks often block devices from seeing each other.

```bash
npm install
npm run dev
```

`npm start` does the same thing. The server prints LAN addresses like:

```text
TV     https://192.168.1.20:8443/tv
Phone  https://192.168.1.20:8443/phone
```

Open the TV link on the computer, then fullscreen it onto the television. Scan the QR code with the phone.

### The certificate warning is expected

Mobile browsers only allow the camera on `https://` pages. This app generates a self-signed certificate for localhost and your LAN addresses the first time it starts. Browsers do not trust it until you say so, once per device:

- **Chrome or Edge (computer or Android):** Advanced → **Proceed to the site** / **Proceed anyway**.
- **iPhone Safari:** Show Details → **visit this website** → Visit. If the camera still fails, reload after that approval.
- **macOS Safari:** Show Details → visit this website.

The pairing card on `/tv` repeats these steps. After you accept the warning, the page is a secure context and the phone camera can start.

## Put it on an 85-inch Roku TV

The picture is rendered by the computer, not by the Roku browser.

**HDMI (preferred).** Plug the computer into the TV and set the Roku input to that HDMI port. This is the low-latency path. Head motion and the picture stay in step.

**Screen mirroring.** AirPlay, Miracast, or a Roku screen-share app also works: fullscreen `/tv` on the computer and mirror that display. Mirroring adds a little delay, so the parallax can feel slightly behind your head. Use HDMI when you want the illusion tight.

Then:

1. Fullscreen `/tv`. The pairing card shows a QR code and the phone URL.
2. Scan it. Accept the certificate on the phone if asked, and allow the camera.
3. Prop the phone at the **bottom-center** of the TV, front camera facing you, screen not covered. A short shelf or the TV stand is enough. Pick **Top center** in the phone controls if you mount it above the set instead.
4. Choose an environment. The pairing card hides once the phone connects. Press **O** or **Pair** to bring it back.

Sit a known distance away and check the phone’s **z** readout. If 150 cm away reads far from 150, nudge **Camera FOV** until it matches, then tap **Recenter viewer** while you are centered.

## What you can look at

1. **Grassy Hills** — rolling sunlit ground, wind in the grass, a sky with drifting clouds, a distant ridge, trees, and pollen.
2. **Cozy Fireplace** — a masonry hearth, layered shader flames, rising embers, and a room deep enough that the sill reads as a real ledge.
3. **Gaussian Splat** — a built-in twilight lantern garden made of `SplatMesh` splats, so the pipeline works with no download. Drop a `.ply`, `.spz`, `.splat`, or `.ksplat` on the TV, or send one from the phone. **Rotate upright** cycles the scan if it comes in on its side. World Labs, Polycam, and Luma exports are the expected files.

The window frame and sill are on by default. They sit on the glass plane so the parallax is obvious. Toggle them with **F** or the phone checkbox.

## Keys on the TV

| Key | Action |
| --- | --- |
| 1 / 2 / 3 | Hills, fireplace, splat |
| WASD | Move the preview head left, right, closer, farther |
| Q / E | Down / up |
| Mouse | Move the preview head across the glass |
| Wheel | Step closer or farther |
| O or Esc | Show or hide pairing |
| M | Force mouse preview even while a phone is connected |
| F | Window frame |
| [ / ] | Parallax strength |
| R | Recenter the mouse preview |
| G | Rotate a loaded splat |

With no phone connected, mouse and WASD drive the view so you can judge the illusion from the couch-side computer. A connected phone takes over until you press **M**.

## How the tracking works

The phone runs MediaPipe Face Landmarker on the front camera. Iris landmarks and a 63 mm inter-pupillary distance estimate distance. The image position, plus the camera field of view, estimates left/right and up/down in centimeters relative to the phone. The mount offset (about **−55 cm** for the bottom of an 85-inch 16:9 TV) shifts that into TV-center coordinates.

A One Euro filter smooths the stream. **Smoothing** is the minimum cutoff (lower is silkier when you hold still). **Responsiveness** is beta (higher keeps up when you move quickly). Updates go over a WebSocket at the camera rate, typically 30–60 Hz.

The TV builds an asymmetric frustum with Three.js `Matrix4.makePerspective(left, right, top, bottom, near, far)`. The camera stays perpendicular to the glass. Only the frustum shears, which is the Kooima / Johnny Chung Lee virtual-window model. Parallax `1` is the physical result. `0` is a centered view.

## Production server

```bash
npm run build
npm run serve
```

`serve` hosts the built files with the same HTTPS port and WebSocket relay. `/tv` and `/phone` redirect to `?mode=tv` and `?mode=phone`, because the production assets are relative and GitHub Pages serves the site from `/3DTVWindow/`.

Pushing `main` runs `.github/workflows/pages.yml`, which builds with `VITE_BASE_PATH=./` and deploys `dist/` to GitHub Pages.

## Tests

```bash
npm test
npm run build
```

`npm test` checks the off-axis corners, parallax direction, the One Euro filter, the IPD depth estimate, and mode routing. `scripts/verify-static.mjs` serves `dist/` under `/3DTVWindow/` and checks Mirror Mode for console errors, missing files, and parallax. `scripts/verify.mjs` does the same for the local HTTPS `/tv` and `/phone` pages.

## Troubleshooting

- **Phone cannot open the URL.** Use the LAN address from the terminal, not `localhost`. Confirm both devices are on the same network and that a VPN or guest Wi-Fi is off. Allow Node through the computer firewall on port 8443.
- **Camera button does nothing.** You are probably still on the certificate warning, or the page was opened as `http://`. Use the `https://` link and proceed anyway.
- **The world swims or feels too strong.** Lower parallax. Recenter. Correct the TV size if it is not 85 inches.
- **Depth feels wrong.** Adjust camera FOV, then recenter.
- **Splat is on its side.** Press Rotate upright on the phone, or **G** on the TV.
- **The view is black.** The computer needs WebGL2. Update the GPU driver, or try another browser on the computer that is plugged into the TV.
