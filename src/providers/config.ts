const read = (key: string, env?: string) => localStorage.getItem(key) || env || '';

export const spotifyClientId = () => read('musinder.spotify.clientId', import.meta.env.VITE_SPOTIFY_CLIENT_ID);
export const appleToken = () => read('musinder.apple.devToken', import.meta.env.VITE_APPLE_DEVELOPER_TOKEN);
export const setSpotifyClientId = (v: string) => localStorage.setItem('musinder.spotify.clientId', v.trim());
export const setAppleToken = (v: string) => localStorage.setItem('musinder.apple.devToken', v.trim());
