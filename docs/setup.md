# Other ways to run Musinder

The [README](../README.md) covers the Windows app for Apple Music. This page covers running from source, Spotify, the browser extension and hosting.

## From source

With Node 24:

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

## Desktop app from source

- `npm run app:install` puts a Musinder icon on the Windows desktop. Run it again after changing the code.
- On other systems, use `npm run build:app` and then `npm run app`, with Chrome installed.
- `npm run package` builds the installer and the portable zip into `release/`. It needs [Inno Setup 6](https://jrsoftware.org/isinfo.php).

## Browser extension for Apple Music

Does the same as the desktop app inside your normal Edge or Chrome, without the phone option. Run `npm run build:extension`, open `edge://extensions` or `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose `dist-extension`. Sign in at https://music.apple.com, then press the Musinder button in the toolbar.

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
