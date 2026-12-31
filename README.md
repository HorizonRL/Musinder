<div align="center">

<img src="public/icon-192.png" width="88" alt="">

# Musinder

**Clean up your music one swipe at a time.**<br>
Swipe right to keep a song, left to cut it.

![status: ready](https://img.shields.io/badge/status-ready-2ea44f)

[**Try the demo in your browser**](https://horizonrl.github.io/Musinder/?demo) &nbsp;|&nbsp; [**Download for Windows**](https://github.com/HorizonRL/Musinder/releases/latest)

<img src="docs/desk.gif" width="800" alt="Choosing a playlist, swiping songs left and right, then reviewing and removing three of them">

</div>

## What it does

Pick a playlist, an artist, an album or your whole library, and go through it one song at a time. Musinder plays previews as you go, if you want.

**Nothing is removed while you swipe.** Your cuts wait on a review screen until you confirm them.

| | |
| --- | --- |
| <img src="docs/pick.png" alt="Choosing what to clean up, with an unfinished list at the top"> | **Stop any time.** Your place in every list is saved, so a library of thousands doesn't have to be done in one go. |
| <img src="docs/swipe.png" alt="Swiping through a library, with the cut and kept songs at the sides"> | **Go fast.** Use the arrow keys, or settle everything left by an artist with one press. Undo takes back any swipe. |
| <img src="docs/review.png" alt="Reviewing the songs that are about to be removed"> | **Change your mind.** Spare a song before removing, stop a removal halfway, or look up what you removed later. |

It can also put songs that look saved more than once side by side, so you can keep the best copy.

## Swipe on your phone

<img src="docs/phone.gif" width="260" align="right" alt="Swiping through a playlist on a phone">

Press **Use phone** in the Windows app, turn on phone access, and scan the code. Your PC does the removing, so keep Musinder open there, with both on the same Wi-Fi.

- If Windows asks about network access, allow private networks.
- The code is the key to your music, so don't share it. Turning phone access off unpairs every phone.
- The connection is not encrypted. Only use it on a network you trust.
- Each device keeps its own place in a list.

<br clear="right">

## Get it (Windows, Apple Music)

You need 64-bit Windows 10 or 11 and Microsoft Edge, which comes with Windows. [Download](https://github.com/HorizonRL/Musinder/releases/latest) one of these:

- **Musinder-Setup** installs it, with no administrator rights needed. To update, run the newer setup.
- **Musinder-Portable** runs from a folder. Extract the whole zip, then open `Musinder.exe`. Your sign-in stays in its `data` folder, so never share that folder.

Windows may warn about an unknown publisher, because the files are not signed. Each release lists checksums so you can compare your download.

Then press **Continue with Apple Music** and sign in. You only do that once.

**Spotify** works too, but needs Spotify Premium, an app registration of your own and some setup. See [other ways to run Musinder](docs/setup.md).

## Good to know

| You clean up | A cut song leaves | Can it be put back? |
| --- | --- | --- |
| A playlist | That playlist only | Yes, right after. Apple Music adds it at the end. |
| Your library, an artist or an album | Your library, and on Apple Music every playlist too | Spotify: yes, right after. **Apple Music: no.** |

**Removed** lists everything taken out on that device, so you can find a song and add it again yourself.

- **Start with one song you don't mind losing.** On Apple Music, removing from a playlist has been tried on a real account. Whole-library removal and putting songs back have only been tested against a stand-in so far.
- **It may stop working.** Apple has no official way for apps to remove music. Musinder makes the same requests as Apple's own web player, and Apple could change those.
- **Some playlists can't be edited.** For those, Musinder makes a cleaned copy and leaves the original alone.

Keys: `←` cut, `→` keep, `↑` or `Ctrl+Z` undo, space for previews.

## Your account and privacy

- You sign in on Apple's own page, on your own PC. The sign-in is stored there, in a browser profile in `.musinder` in your user folder (or in `data` for the portable version).
- Musinder never sees your password, and its code doesn't read your sign-in tokens. It asks the Apple Music page to make each request.
- There is no Musinder server, no account and no tracking. Requests go to Apple or Spotify only.
- On a shared computer, anyone using the same Windows account can open your signed-in Musinder.

## Build it yourself

With Node 24: `npm install`, then `npm run dev`. [Setup and tests](docs/setup.md).

---

Not affiliated with Apple, Spotify or Tinder. The songs and covers shown here are invented.
