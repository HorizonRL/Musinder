# Musinder

Clean up your Spotify or Apple Music library one swipe at a time. Swipe right to keep a song, left to cut it. Works in desktop and phone browsers, and can be added to a phone's home screen.

| Go through | A left swipe removes the song from |
| --- | --- |
| One playlist | That playlist |
| Everything | Your library |
| One artist | Your library |
| One album | Your library |

Swipes are only marked at first. Nothing is removed until you confirm on the review screen. Your place in each list is saved in the browser. Spotify removals can be put back right after they are made.

For big libraries:

- **Pick up where you left off** lists unfinished lists and cuts you haven't confirmed yet.
- **Cut all / Keep all** settles every remaining song by the current artist. One undo takes it back.
- **Order** starts with the oldest or newest songs, or shuffles them.
- **Possible repeats** (under Everything) puts songs saved more than once side by side. Remasters count as the same song; live versions and remixes don't.

On a keyboard: `←` cut, `→` keep, `↑` undo.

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

The browser extension needs no developer account. It works in Edge and Chrome on a computer.

1. Run `npm install`, then `npm run build:extension`.
2. Open `edge://extensions` or `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the `dist-extension` folder.
4. Sign in at https://music.apple.com, then press the Musinder button in the toolbar.

Musinder asks your open Apple Music tab to make each request, using the same requests Apple's web player makes when you remove a song there. The extension can only reach music.apple.com, and never sees your sign-in.

- Removing a song from the library also takes it out of every playlist, and Musinder can't put it back.
- Playlists Apple marks as not editable get a cleaned copy instead.
- Apple doesn't document or support this route. It may stop working if the web player changes.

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
