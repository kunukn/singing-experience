# <img src="icons/troubleshooting.svg" width="32" height="32" align="absmiddle" alt="" /> Troubleshooting

Something not working in [Singing Experience](https://www.syng.fun)? Most problems come from microphone permission or how the device routes audio. Find yours below.

## <img src="icons/mic-denied.svg" width="24" height="24" align="absmiddle" alt="" /> Microphone access was denied

If you accidentally blocked microphone access, the browser remembers your choice and won't ask again. The app needs microphone permission to hear your voice — without it, nothing will work.

**How to re-enable:**

- **Chrome / Edge (desktop)** — click the 🔒 lock (or tune/slider) icon in the address bar → find **Microphone** → change to **Allow** → reload the page.
- **Firefox (desktop)** — click the 🔒 lock icon → **Connection secure** → **More information** → **Permissions** tab → find **Use the Microphone** → remove the block.
- **Safari (Mac)** — Safari menu → **Settings** → **Websites** → **Microphone** → find the site and change to **Allow**.
- **Safari (iPhone / iPad)** — open **Settings** → **Apps** → **Safari** → **Microphone** → set to **Allow** (or **Ask**).
- **Chrome (Android)** — tap the 🔒 lock icon in the address bar → **Permissions** → **Microphone** → change to **Allow**.

## <img src="icons/mic-permission.svg" width="24" height="24" align="absmiddle" alt="" /> Why does iOS keep asking for microphone permission on a specific website even though I have accepted?

iOS Safari treats web microphone permission as per-session by default, not per-site. "Accepting" only lasts until the tab/browser closes.

**The fix: use Safari and set the site to Allow.** Open [syng.fun](https://www.syng.fun) in a Safari tab, tap the page menu button in the address bar (**aA** on older versions), find **Website Settings** and set **Microphone** to **Allow**. You can also set the default for all sites in **Settings → Apps → Safari → Microphone**.

<img src="ios-page-menu.png" alt="iOS Safari Page Menu showing Website Settings for syng.fun with Microphone set to Allow" width="280" />

**These keep asking, and there is no setting to stop it:**

- **The app on your Home Screen** — it asks again each time it is opened afresh, and ignores the Allow you set in Safari. This is a [known iOS limitation](https://bugs.webkit.org/show_bug.cgi?id=327237). Tap **Allow** each time, or use a Safari tab instead. The two keep separate data, so your high scores, settings and saved recordings don't carry over.
- **Other iOS browsers** (Chrome, Firefox, Edge) — they run on the same WebKit engine but hide the per-site setting.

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

## <img src="icons/wrong-mic.svg" width="24" height="24" align="absmiddle" alt="" /> The wrong microphone is recording

**USB microphone or audio interface.** Safari on iPhone and iPad sometimes ignores a USB microphone and records from the built-in one, even when the same microphone works in Voice Memos. This is a [known Safari bug](https://bugs.webkit.org/show_bug.cgi?id=211192), and it depends on the microphone. Chrome on Android has had [the same problem](https://github.com/webrtc/samples/issues/1498).

1. **Choose the microphone yourself** (iPhone / iPad) — while the app is listening, open **Control Center**, tap the browser's name at the top, tap **Input** and pick your microphone.
2. **Check which one is used** — record while you tap the USB microphone, then the phone or tablet. The louder tap is the microphone in use.
3. **If it is still the built-in one** — record in another app, such as Voice Memos, and upload the file to the Song Analyser or Voice Effects.

**Bluetooth headphones.** While the microphone is on, your device may switch to the headphones' own microphone, and both the recording and the sound you hear can drop to phone-call quality. Bluetooth also plays sound late, which makes it hard to sing in time. Use wired headphones, or the device's own speaker and microphone.
