# Musinder

Clean up your Spotify or Apple Music library one swipe at a time. Swipe right to keep a song, left to cut it. Works in desktop and phone browsers, and can be added to a phone's home screen.

| Go through | A left swipe removes the song from |
| --- | --- |
| One playlist | That playlist |
| Everything | Your library |
| One artist | Your library |
| One album | Your library |

Swipes are only marked at first. Nothing is removed until you confirm on the review screen. Your place in each list is saved in the browser, and a reload carries on where you were. A removal can be stopped partway. Right after one, **Put them back** undoes it for Spotify and for Apple Music playlists (Apple adds them at the end). **Removed** lists everything taken out on this device.

For big libraries:

- **Pick up where you left off** lists unfinished lists and cuts you haven't confirmed yet.
- **Cut all / Keep all** settles every remaining song by the current artist. One undo takes it back.
- **Order** starts with the oldest or newest songs, or shuffles them.
- **Possible repeats** (under Everything) puts songs saved more than once side by side. Remasters count as the same song; live versions and remixes don't.

On a keyboard: `←` cut, `→` keep, `↑` or `Ctrl+Z` undo, space to play previews as songs come up.

## Download for Windows (Apple Music)

Needs Windows 10 or 11 (64-bit) and Microsoft Edge, which comes with Windows. Two versions are on the releases page:

- **Musinder-Setup** installs it for you, with a Start menu entry. No administrator rights needed. To update, run the newer setup.
- **Musinder-Portable** runs from a folder. Extract the whole zip, then open `Musinder.exe`. Your sign-in and progress stay in its `data` folder, so never share that folder.

Windows may warn about an unknown publisher, because the files are not signed. You sign in to Apple Music on Apple's own page, on your own PC. Musinder has no server and is not affiliated with Apple.

`npm run package` builds both into `release/`. It needs [Inno Setup 6](https://jrsoftware.org/isinfo.php).

## Run it

```
npm install
npm run dev
```

Open http://127.0.0.1:5173 (not `localhost`, which Spotify rejects). The demo works without an account.

## Connect Spotify

1. Create an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard). The owner needs Spotify Premium.
2. Choose Web API and add the redirect URI `http://127.0.0.1:5173/`, including the final slash. For a hosted copy, add its full `https://` address too.
3. Press **Connect Spotify** in Musinder and paste the Client ID, or set `VITE_SPOTIFY_CLIENT_ID` in `.env`.

A new Spotify app only works for its owner and up to five people added under User Management.

"Library" means Liked Songs. Artists and albums are built from Liked Songs. Saved albums, podcasts and local files are not included.

## Apple Music for your own use (free)

The desktop app needs no developer account. On Windows with Node 24 and Edge, set it up once:

```
npm install
npm run app:install
```

That puts a **Musinder** icon on your desktop. Open it, sign in to Apple Music the first time, and start swiping. Closing the window quits it. After updating the code, run `npm run app:install` again. On other systems, use `npm run build:app` and then `npm run app` with Chrome installed.

The window has two tabs, Musinder and Apple Music. Musinder asks the Apple Music tab to make each request, using the same requests Apple's web player makes when you remove a song there. Your sign-in stays in that tab's browser profile, in `.musinder` in your user folder.

- Removing a song from the library also takes it out of every playlist, and Musinder can't put it back. Its name stays under **Removed**, so you can add it again yourself.
- Playlists Apple marks as not editable get a cleaned copy instead.
- Apple doesn't document or support this route. It may stop working if the web player changes.

### On your phone

Press **Use phone**, turn on phone access, and scan the code. The PC does the removing, so keep Musinder open there, with both on the same Wi-Fi. If Windows asks about network access, allow private networks.

- Phone access is off until you turn it on. Turning it off unpairs every phone.
- The code is the key, so don't share it. The connection is not encrypted, so only use it on a network you trust.
- Each device keeps its own place in a list.

### As a browser extension

The same thing inside your normal Edge or Chrome, without the phone option: run `npm run build:extension`, open `edge://extensions` or `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose `dist-extension`. Sign in at https://music.apple.com, then press the Musinder button in the toolbar.

## Apple Music with a developer account

This is for hosting Musinder as a website. It needs a paid Apple Developer account, and Apple usually refuses removals.

1. Create a MusicKit key and download its `.p8` file. Keep that file private.
2. Run `npm run apple-token -- path/to/key.p8 KEY_ID TEAM_ID`.
3. Press **Connect Apple Music** and paste the token, or set `VITE_APPLE_DEVELOPER_TOKEN` in `.env`. It lasts 180 days.

**Apple does not document any way for apps to delete music, and developers report that attempts are refused.** Musinder tries, and if Apple refuses it does this instead:

- For a playlist, it makes a copy without the songs you cut. The original is untouched.
- For your library, it puts the songs you cut in a playlist called "Musinder: to delete", so you can select them all and delete them in Apple Music.

## Host it

`npm run build` writes a static site to `dist/`. There is no server: sign-in tokens stay in the visitor's browser, and requests go straight to Spotify or Apple. To use it on a phone it must be served over HTTPS.

## Test

```
npm test       # logic and service code
npm run e2e    # the built app in a browser, desktop and phone, with stand-ins for Spotify and Apple
```

The browser tests use an installed Edge (Windows) or Chrome. Set `PW_CHANNEL` to choose another.
