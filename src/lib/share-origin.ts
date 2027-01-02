/** The live site's main address. Only this one is public: other vercel.app addresses sit behind Vercel's login. */
export const LIVE_ORIGIN = "https://swingscore-flame.vercel.app";

/**
 * The origin to put in a link that someone else will open, such as a judge or heat list link.
 * On any vercel.app address (for example the longer team address a sign-in email can land on)
 * this is always the main address, so shared links never ask for a Vercel login.
 * Anywhere else, such as localhost or a phone on the same Wi-Fi, it is the address in use.
 */
export function shareOrigin(currentOrigin: string): string {
  let host: string;
  try {
    host = new URL(currentOrigin).hostname;
  } catch {
    return currentOrigin;
  }
  return host.endsWith(".vercel.app") ? LIVE_ORIGIN : currentOrigin;
}
