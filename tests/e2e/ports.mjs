// Ports of the two web servers that Playwright starts (task 3.4).
//
// They are high and unusual on purpose. Port 4173, which these tests used before, is the
// default of several common dev servers, and another program on the same machine was already
// using it. If one of these two is also taken, the run stops with "already used" and no test
// runs against the wrong server.
export const FIXTURE_PORT = 47311; // the fixture archive (runtime.spec.mjs)
export const APP_PORT = 47312; // the real apps built into dist/ (one spec for each app)
