# ASCII Koi Endless Yin-Yang New Tab

A zero-dependency Manifest V3 Chrome extension that replaces the New Tab page with a 60 FPS procedural micro-ASCII simulation of two koi swimming in an endless yin-yang orbit across a dark pond.

## Demo

<!-- Drag and drop your demo video here in the GitHub editor -->

- Procedural 60 FPS micro-ASCII yin-yang koi pond with soft bloom, water caustics, and drifting gold sparks
- Click-triggered expanding ASCII water ripples across the pond surface
- Minimalist low-opacity bottom HUD featuring a toggleable clock, voice search, and editable `localStorage` shortcuts

## Features

- **High-Density Micro-ASCII Pond:** Full-viewport HTML5 Canvas (`rgb(2, 3, 5)`) using a crisp monospace glyph atlas (`Consolas`, `Courier New`, `monospace`) for fine embroidery-like ASCII shading.
- **Yin-Yang Koi Pair:** Contrasting golden/copper and silver/pearl koi orbiting 180 degrees apart with procedural multi-segment spines, traveling S-curve body motion, sweeping pectoral and pelvic veil fins, and twin-lobed ribbon caudal tails.
- **Soft Luminous Bloom:** Multi-radius offscreen glow pass radiating warm amber and cool silver light around the koi.
- **Atmospheric Water & Sparks:** Faint broken horizontal caustic light currents and ~60 drifting warm-gold `.` spark particles twinkling in the water.
- **Minimal Low-Opacity HUD & Shortcuts:** Subtle bottom bar with a 24h/12h toggleable clock, date, search input with Web Speech API voice search (using Chrome's default search engine), and an editable monospace text shortcut row stored in `localStorage`.

## Load Unpacked in Chrome

1. Clone (`git clone https://github.com/lulzbot02/ascii-koi-endless-yinyang-newtab.git`) or download this repository to your computer.
2. Open Google Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `ascii-koi-endless-yinyang-newtab` folder.
5. Open a new tab to view the koi pond.

## Keyboard Shortcuts & Controls

- **Click pond:** Creates expanding ASCII water ripples on the surface.
- **`Space`:** Pause or resume the koi pond animation.
- **`G`:** Toggle the soft bloom / glow effect on or off.
- **`/`:** Focus the search bar (`Esc` to clear, cancel voice input, or unfocus).
- **Voice search (mic icon):** Click the microphone button to speak a search query (`Esc` or click again to stop).
- **Shortcuts (`+` / `×`):** Add up to 8 custom text shortcuts (`Esc` to cancel) or hover a link to remove it.
- **Click clock:** Switch between 24-hour and 12-hour time formats.

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
