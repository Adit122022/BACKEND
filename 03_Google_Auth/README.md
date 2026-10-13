# Google Authentication with Express, Passport, MongoDB, and React

This guide explains how to add Google sign-in to an existing application or create a new Google-authenticated project. The examples in this folder use Node.js, Express, Passport's Google OAuth 2.0 strategy, MongoDB/Mongoose, JWTs, and React/Vite.

> Google sign-in answers **who the user is** (OpenID Connect). It does not automatically give your app permission to use Gmail, Drive, or other Google APIs. Request those API scopes separately only when you need them.

## Contents

- [What happens during sign-in](#what-happens-during-sign-in)
- [Choose a session or JWT](#choose-a-session-or-jwt)
- [Create Google OAuth credentials](#create-google-oauth-credentials)
- [Option A: add Google sign-in to an existing project](#option-a-add-google-sign-in-to-an-existing-project)
- [Option B: create a new project](#option-b-create-a-new-project)
- [Frontend integration](#frontend-integration)
- [Run this repository's example](#run-this-repositorys-example)
- [Production checklist](#production-checklist)
- [Troubleshooting](#troubleshooting)
- [Concept glossary](#concept-glossary)

## What happens during sign-in

1. The browser navigates to your backend's `/auth/google` endpoint.
2. Passport redirects the browser to Google's authorization page with your client ID, callback URL, and requested identity scopes (`openid`, `profile`, and `email`).
3. The user signs in and approves the request. Google redirects to the **backend callback URL** registered in Google Cloud.
4. Passport validates the OAuth response and supplies the Google profile to your verify callback.
5. Your app finds or creates its own user record. Use Google's stable account `sub`/profile ID as the provider ID; email is a profile attribute and can change.
6. Your app creates its own session or application token, then redirects or responds to the frontend.
7. Later API requests authenticate using your app's session cookie or app-issued access token. Do not use Google's access token as your app's login token.

The redirect URI is a backend endpoint even when the UI is a separate React app. It must match the URI registered in Google Cloud exactly, including scheme, host, port, path, and trailing slash.

## Choose a session or JWT

Pick one application authentication model and use it consistently.

### Server session (often simplest for a browser app)

Express stores session state server-side and sends the browser a session ID in a cookie. Configure `HttpOnly`, `Secure` (on HTTPS), and an appropriate `SameSite` policy; use a persistent session store in production rather than Express's in-memory store. Protect state-changing requests against CSRF. This avoids storing bearer tokens in browser JavaScript storage.

### JWT bearer token

Your backend issues a **short-lived app JWT** after it has authenticated the Google user. The frontend sends it as `Authorization: Bearer <token>`. Define expiry, validate signature and expiry on every protected route, and plan revocation/refresh behavior. Avoid putting tokens in query strings: URLs can leak into browser history, server logs, analytics, and referrer headers. Prefer a secure `HttpOnly` cookie or a one-time exchange code that the frontend redeems over HTTPS.

The example project currently returns a JWT in a `?token=` redirect and stores it in `localStorage`; this is suitable only as a learning demonstration and should be replaced for a real deployment.

## Create Google OAuth credentials

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create or select a Cloud project for the application.
2. Configure the OAuth consent/Google Auth Platform branding and audience settings. Provide the application name, support email, and developer contact details. Choose the audience appropriate to the app (internal Workspace users or external users). While an external app is in testing, add the accounts that need to test it.
3. Create an OAuth client with application type **Web application**.
4. Configure **Authorized JavaScript origins** for browser origins where applicable, such as `http://localhost:5173` in local Vite development and your production frontend origin. Origins have no path.
5. Configure **Authorized redirect URIs** for the backend callback, for example `http://localhost:5000/auth/google/callback` and `https://api.example.com/auth/google/callback`. These are full URLs and must exactly match your server callback.
6. Save the client ID and client secret. Keep the secret on the server only. Never put it in React/Vite variables, commit it, or expose it in client-side code.
7. For production, use HTTPS and complete any Google verification or publishing requirements that apply to your app and requested scopes. Basic identity scopes are `openid`, `email`, and `profile`.

Google's console labels may move as the Google Auth Platform evolves; follow the current console prompts. See Google's [web server OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server) and [OpenID Connect guide](https://developers.google.com/identity/openid-connect/openid-connect).

## Option A: add Google sign-in to an existing project

### 1. Identify the boundaries

You need a backend callback URL, a frontend origin, a user model, a chosen session/JWT strategy, and a post-login destination. Keep the backend responsible for OAuth client secrets and user creation. Do not start a second user system if your app already has one; link Google identity to the existing account model.

### 2. Install the backend dependencies

From the backend directory (skip packages you already use):

```bash
npm install passport passport-google-oauth20 dotenv
# If your app issues JWTs:
npm install jsonwebtoken
# If your app stores users in MongoDB:
npm install mongoose
```

Keep the existing Express app, middleware, routes, and database connection. Add the Passport strategy once during server startup, before mounting auth routes.

### 3. Add server environment variables

Add to the backend `.env` file (not the frontend `.env`):

```env
GOOGLE_CLIENT_ID=your-web-client-id
GOOGLE_CLIENT_SECRET=your-web-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/auth/google/callback
FRONTEND_URL=http://localhost:5173
JWT_SECRET=replace-with-a-long-random-secret
MONGO_URI=mongodb://127.0.0.1:27017/your_database
```

Use the same callback URL in the Google Cloud client settings. Generate a separate strong secret for the app's JWT/session. Add `.env` to `.gitignore`; provide production values through the hosting provider's secret manager.

### 4. Extend the user model

Store a provider identity and enforce uniqueness. For this Passport strategy, `profile.id` is Google's stable subject identifier:

```js
const userSchema = new mongoose.Schema({
  googleId: { type: String, unique: true, sparse: true },
  email: { type: String, required: true, unique: true },
  name: String,
  profilePicture: String,
  role: { type: String, enum: ["user", "admin"], default: "user" },
});
```

If users can sign in with passwords too, make the password optional and design an explicit account-linking flow. Do not silently link accounts based only on an unverified email. Handle duplicate key errors and users who deny consent. For other identity providers, store provider and provider subject together (for example `{ provider: "google", subject: profile.id }`).

### 5. Configure Passport

Create a strategy module such as `src/config/passport.js`:

```js
const passport = require("passport");
const { Strategy: GoogleStrategy } = require("passport-google-oauth20");
const User = require("../models/User");

passport.use(new GoogleStrategy(
  {
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL,
  },
  async (_accessToken, _refreshToken, profile, done) => {
    try {
      const googleId = profile.id;
      const email = profile.emails?.[0]?.value;
      if (!googleId || !email) return done(null, false);

      let user = await User.findOne({ googleId });
      if (!user) {
        user = await User.create({
          googleId,
          email: email.toLowerCase(),
          name: profile.displayName,
          profilePicture: profile.photos?.[0]?.value,
        });
      }
      return done(null, user);
    } catch (error) {
      return done(error);
    }
  }
));
```

This guide uses Passport without persistent Passport sessions (`session: false`) and lets the application issue its own JWT. If choosing server sessions instead, configure `serializeUser`/`deserializeUser`, a persistent session store, `passport.session()`, and secure cookie settings.

### 6. Add auth routes

Mount these routes under `/auth`. The success handler should issue your app's session/token or redirect using a safe, configured frontend URL. Never accept an arbitrary redirect destination from an unvalidated query parameter.

```js
const router = require("express").Router();
const passport = require("passport");
const jwt = require("jsonwebtoken");

router.get("/google", passport.authenticate("google", {
  scope: ["openid", "email", "profile"],
}));

router.get("/google/callback",
  passport.authenticate("google", { session: false, failureRedirect: "/login?error=google" }),
  (req, res) => {
    const appToken = jwt.sign(
      { sub: req.user.id },
      process.env.JWT_SECRET,
      { expiresIn: "15m", issuer: "your-app" }
    );
    // Demonstration only. Prefer a secure cookie or a one-time exchange code.
    res.redirect(`${process.env.FRONTEND_URL}/auth/complete?token=${encodeURIComponent(appToken)}`);
  }
);

module.exports = router;
```

This abbreviated redirect demonstrates the hand-off only; production should avoid the query-string token as described above. If session-based, the callback can establish the session and redirect without creating a JWT. Add logout and account deletion behavior that clears your app's session/token; revoking Google consent is a separate operation and is needed only if the app retained Google API authorization.

### 7. Protect API routes

For JWT mode, verify the app token on each request, check that the user still exists, and return `401` on missing/invalid/expired credentials. For session mode, use the session identity. Authorization is separate: a valid login does not make someone an admin. Do not allow the client to set privileged roles. Never log tokens, authorization codes, client secrets, or full authentication profiles.

### 8. Connect frontend login

Use a full browser navigation to the backend login endpoint; OAuth redirects should not be made using `fetch`/Axios:

```js
window.location.assign(`${import.meta.env.VITE_API_URL}/auth/google`);
```

The frontend can use a normal link or button to trigger that navigation. Set `VITE_API_URL` to the backend base URL (Vite-exposed variables are public). On completion, consume the chosen session or token hand-off, then load the current-user endpoint and handle cancellation/errors. Restrict CORS to the frontend origin when using cross-origin API calls. For cookies, configure `credentials: true` in both Express CORS and browser requests, and choose compatible `SameSite`/`Secure` settings.

## Option B: create a new project

The following is a minimal setup sequence. Choose CommonJS or ES modules consistently across the backend; the code in this repository's backend uses CommonJS.

```bash
mkdir google-auth-app
cd google-auth-app
mkdir backend
cd backend
npm init -y
npm install express dotenv passport passport-google-oauth20 mongoose jsonwebtoken cors helmet
```

Create `backend/server.js`, a user model, Passport config, auth routes, and auth middleware using [Option A](#option-a-add-google-sign-in-to-an-existing-project). At minimum, the server should load `.env`, connect to MongoDB, configure CORS/security middleware, load the Passport strategy, mount `/auth`, mount protected `/api` routes, and listen on the configured port. Create a frontend separately if required:

```bash
cd ..
npm create vite@latest frontend -- --template react
cd frontend
npm install
```

Add `VITE_API_URL=http://localhost:5000` in `frontend/.env.local` and use the frontend integration snippet above. Register the backend callback and frontend origin in the Google OAuth client. Add `.env*`, `node_modules/`, build outputs, and local database files to `.gitignore`. Create independent development and production OAuth clients/redirect URLs where practical.

### Suggested layout

```text
google-auth-app/
  backend/
    src/
      config/passport.js
      middleware/requireAuth.js
      models/User.js
      routes/auth.js
      routes/user.js
    server.js
    .env                 # local only; never commit
  frontend/
    src/
      components/GoogleLoginButton.jsx
      pages/Login.jsx
    .env.local           # public API URL only
```

## Frontend integration

A successful authentication should result in a stable app identity, not a Google profile blob being trusted by the browser. Fetch `/api/user/me` after login to populate the UI. On logout, clear the app session or token and client-side user state. Protected React routes improve navigation but are not security boundaries: enforce authentication and roles on every backend endpoint as well.

For cookie authentication, the frontend and API must use credentials and the server must set explicit allowed origins. For bearer-token authentication, attach the app-issued token to API requests, handle `401` by returning to sign-in, and avoid persisting sensitive tokens in `localStorage` when a secure cookie-based design is feasible.

## Run this repository's example

### Minimal intro example

`intro/app.js` runs an Express server on port `3000`. Create `03_Google_Auth/intro/.env`:

```env
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
JWT_SECRET=a-long-random-secret
```

Set the Google redirect URI to `http://localhost:3000/auth/google/callback`, then:

```bash
cd 03_Google_Auth/intro
npm install
node app.js
```

The callback responds with a JSON JWT. This is a backend learning example, not a complete user persistence or frontend login flow.

### MERN project example

Create `03_Google_Auth/project/backend/.env`:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/devhub
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/auth/google/callback
JWT_SECRET=a-long-random-secret
SESSION_SECRET=a-different-long-random-secret
FRONTEND_URL=http://localhost:5173
```

Register the callback URI in Google Cloud. Install and start the backend and frontend in separate terminals:

```bash
cd 03_Google_Auth/project/backend
npm install
node server.js
```

```bash
cd 03_Google_Auth/project/frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The frontend currently sends the browser to `http://localhost:5000/auth/google` and expects the callback to return to `/login?token=...`.

### Current example limitations to fix

The project is a teaching starter and needs these changes before it will work consistently or be production-ready:

- `src/config/passport.js` looks up `googleId`, but `src/models/User.js` does not define or save `googleId`. Add it as a unique provider identifier.
- The Passport strategy creates a JWT but does not persist the user consistently with the current model. Ensure the strategy returns the saved user and issue the app token in a clearly defined callback step.
- The configured callback is hard-coded as a relative path. Use `GOOGLE_CALLBACK_URL` and ensure it matches Google Cloud's exact redirect URI.
- The backend expects `JWT_SECRET` and `SESSION_SECRET`; the old `project/README.md` listed different environment variables and ports. This guide's example variables match the current backend.
- The backend enables `express-session`/`passport.session()` even though its Google route uses `{ session: false }`. Choose and configure one strategy (sessions or JWT) rather than keeping unused/conflicting setup. The current in-memory session store is not production-safe.
- Frontend Vite development runs on port `5173`, while frontend code hard-codes that origin and the backend code hard-codes both ports. Move these URLs into environment configuration.
- The callback places the JWT in a URL query string, and Login saves it to `localStorage`. Use a safer cookie or one-time code hand-off for production.
- `ProtectedRoute` parses `localStorage.getItem("user")` without handling a missing or invalid value, and the login page does not fetch/store the user object expected by the admin route. Load current user state from a backend endpoint and handle parse/auth errors.
- The API helper uses `/user`, but the backend mounts routes at `/api/user`; configure a Vite proxy or use the correct API base URL. The current `vite.config.js` does not define a proxy.
- Restrict CORS to the frontend origin; do not use a broad default policy in a deployed app. Make sure API auth middleware sets `req.user` to a found user and returns `401` if the account no longer exists.
- `npm start` scripts are not defined in the backend package. Use `node server.js` or add a start script.

## Production checklist

- Use HTTPS for deployed frontend and callback URLs; keep client secrets and signing keys in a server-side secret manager.
- Use exact, owned JavaScript origins and callback URLs; use separate credentials for local and production where appropriate.
- Request only `openid`, `email`, and `profile` unless additional Google API access is genuinely needed.
- Use Google's stable `sub`/Passport `profile.id` as the Google identity key, not email.
- Validate account-linking rules and database uniqueness; do not trust client-provided email, role, or user ID.
- Choose session or JWT auth deliberately. For sessions, use a persistent store, secure cookies, CSRF defenses, and session rotation. For JWTs, use short expiry, safe storage, verification, and a revocation/refresh plan.
- Validate `state`/CSRF protections in the OAuth flow. Passport's OAuth strategy handles flow details; retain its protections and do not bypass the callback handler.
- Add rate limits and safe error handling. Do not reveal secrets, raw OAuth errors, access tokens, or JWTs in logs.
- Enforce authorization at the API, validate inputs, and use least-privilege database credentials.
- Provide privacy/contact information and satisfy applicable consent-screen publishing and verification requirements.
- Test sign-in success, cancellation, duplicate accounts, missing email, expired credentials, logout, and protected endpoints before release.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `redirect_uri_mismatch` | Callback URL differs from Google Cloud configuration. Match scheme, host, port, path, and trailing slash exactly. |
| `invalid_client` | Client ID/secret are wrong, missing from backend env, or belong to a different OAuth client/project. Restart the backend after env changes. |
| `Cannot GET /auth/google` | Auth router was not mounted, route prefix differs, or backend is not running at the URL used by the frontend. |
| Google login works but frontend does not | Check callback redirect target, Vite port, frontend route, and browser console/network errors. |
| `MongoServerSelectionError` | MongoDB is unavailable or `MONGO_URI` is incorrect; check service/network and database access. |
| User saved without a Google ID / duplicate user errors | Schema and Passport strategy do not agree, or provider/email uniqueness needs an account-linking policy. |
| CORS error on API calls | Allow the exact frontend origin. For cookies, enable credentials on both server and client; wildcard origins cannot be used with credentialed requests. |
| `401` on protected endpoints | Check token/session hand-off, `JWT_SECRET`, expiry, `Authorization: Bearer` format, and that the user still exists. |

## Concept glossary

- **OAuth 2.0**: Delegated authorization protocol. In a sign-in flow, it transports the authorization response; by itself, OAuth is not an identity protocol.
- **OpenID Connect (OIDC)**: Identity layer built on OAuth 2.0. `openid` requests an ID token and identity claims.
- **OAuth client ID**: Public identifier for this application in Google's system.
- **OAuth client secret**: Confidential server credential. It must never reach browser code or source control.
- **Scope**: Permission/identity information requested. `openid email profile` is enough for basic identity; Gmail/Drive scopes grant additional API permissions.
- **Authorization code**: Short-lived response delivered to the callback and exchanged as part of the server-side flow.
- **Access token**: Credential for calling Google APIs for granted scopes. Keep it distinct from your application's login token.
- **ID token**: Google-signed OIDC identity assertion. If consuming one directly, verify its signature, issuer, audience, and expiry on the server; do not merely decode it.
- **Callback/redirect URI**: Backend endpoint to which Google returns the browser after authorization.
- **Passport strategy**: Adapter that starts the provider flow and handles the provider callback for Express.
- **Application user**: Your own database account and authorization state. Google authenticates identity; your app decides its own roles and access.
- **JWT**: Signed claims your app can issue to represent an authenticated app user. A signature does not encrypt the claims.
- **Session**: Server-managed login state referenced by a browser cookie.

## References

- [Google OAuth 2.0 for Web Server Applications](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
- [Google OpenID Connect reference](https://developers.google.com/identity/openid-connect/reference)
- [Passport Google OAuth 2.0 strategy](https://www.passportjs.org/packages/passport-google-oauth20/)
