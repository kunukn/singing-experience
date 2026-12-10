# <img src="icons/troubleshooting.svg" width="32" height="32" align="absmiddle" alt="" /> Troubleshooting

Something not working in [Singing Experience](https://www.syng.fun)? Most problems come from microphone permission or how the device routes audio. Find yours below.

## <img src="icons/mic-denied.svg" width="24" height="24" align="absmiddle" alt="" /> Microphone access was denied

If you accidentally blocked microphone access, the browser remembers your choice and won't ask again. The app needs microphone permission to hear your voice — without it, nothing will work.

**How to re-enable:**

- **Chrome / Edge (desktop)** — click the 🔒 lock (or tune/slider) icon in the address bar → find **Microphone** → change to **Allow** → reload the page.
- **Firefox (desktop)** — click the 🔒 lock icon → **Connection secure** → **More information** → **Permissions** tab → find **Use the Microphone** → remove the block.
- **Safari (Mac)** — Safari menu → **Settings** → **Websites** → **Microphone** → find the site and change to **Allow**.
- **Safari (iPhone / iPad)** — open **Settings** → **Safari** → **Microphone** → set to **Allow** (or **Ask**).
- **Chrome (Android)** — tap the 🔒 lock icon in the address bar → **Permissions** → **Microphone** → change to **Allow**.

## <img src="icons/mic-permission.svg" width="24" height="24" align="absmiddle" alt="" /> Why does iOS keep asking for microphone permission on a specific website even though I have accepted?

iOS Safari treats web microphone permission as per-session by default, not per-site. "Accepting" only lasts until the tab/browser closes.

**On iOS, use Safari.** Only Safari exposes the per-site permission toggle below — other iOS browsers (Chrome, Firefox, Edge) all run on the same WebKit engine but hide this setting, so they keep re-asking every session.

**Two durable fixes:**

1. **Set the site's permission to Allow** (Safari only) — tap the **aA** (page settings) button in the address bar → **Website Settings** → set **Microphone** to **Allow**. You can also set the global default in **Settings → Safari → Microphone**.

<img src="ios-page-menu.png" alt="iOS Safari Page Menu showing Website Settings for syng.fun with Microphone set to Ask" width="280" />

2. **Install it to the Home Screen** (most reliable, works in any iOS browser) — use **Share → Add to Home Screen**, then launch the app from its home-screen icon. As an installed PWA it runs in its own permission scope, so the microphone grant persists across launches instead of resetting every session.

<img src="ios-add-to-home-screen.png" alt="iOS Safari showing Add to Home Screen" width="280" />

## <img src="icons/no-sound-iphone.svg" width="24" height="24" align="absmiddle" alt="" /> No sound on iPhone or iPad

iPhones and iPads have a **silent mode switch**. When silent mode is on, the browser cannot play any audio — even if the in-app volume is fine.

**Fix:**

- **Older models** — flip the physical silent switch off (so no orange is visible).
- **Newer iPhones and iPads** — open **Control Center** and tap the **Silent Mode** button to turn it off.
- Also check that **Do Not Disturb** is off (Control Center → Focus → Do Not Disturb), as it can suppress audio too.

## <img src="icons/sound-stops.svg" width="24" height="24" align="absmiddle" alt="" /> Sound stops working on iPhone or iPad

iOS Safari is strict about how web pages are allowed to use audio. After certain events, the browser may **suspend** or **interrupt** the app's audio engine, and sound stops playing — even though the buttons still respond.

Common triggers on iOS:

- Switching to another app or browser tab
- Locking the screen or letting it auto-lock
- Receiving a phone call, FaceTime, or activating Siri
- Connecting or disconnecting AirPods, Bluetooth headphones, or a speaker
- Long periods of inactivity in the tab

The app tries to recover automatically the next time you tap a button, but iOS does not always allow it.

**Reliable fix:** **reload the page**. This creates a fresh audio engine, which iOS lets the app use again on your next tap.

**To reduce the chance it happens:**

- Keep the Singing Experience tab in the foreground while you play
- Avoid switching to other audio apps (music, video) mid-session
- Plug in or pair your headphones **before** starting a session, not during

## <img src="icons/no-sound-android.svg" width="24" height="24" align="absmiddle" alt="" /> No sound on Android or other tablets

- Make sure your device **volume is turned up** — use the physical volume buttons.
- Check that **Do Not Disturb** mode is off (it can suppress audio on some devices).
- If you're connected to **Bluetooth headphones or a speaker**, audio may be routed there instead of the device speaker.

## <img src="icons/wrong-output.svg" width="24" height="24" align="absmiddle" alt="" /> Audio plays through the wrong output

If audio seems to play but you can't hear it, your device may be routing sound to a Bluetooth device, HDMI display, or AirPlay receiver. Disconnect external audio devices or switch the output in your device's audio settings.
