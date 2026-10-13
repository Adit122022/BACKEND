# Google sign-in — working notes

These notes show how I think about adding **Sign in with Google** to an Express app, and how the examples in this folder fit together. The backend is the important part: Google confirms a person's identity, then **our app** finds or creates its own user and decides what that user can do.

Examples here use Express, Passport, MongoDB/Mongoose, JWTs, and React/Vite. You can use the same flow with a different database or frontend.

## The flow to keep in your head

```text
React button
  -> GET backend /auth/google
  -> Google sign-in and consent
  -> GET backend /auth/google/callback
  -> find/create our user
  -> create our app session or token
  -> send browser back to React
```

The callback belongs to the **backend**, even when React is hosted separately. Google redirects the browser there after sign-in. The frontend origin and backend callback are different settings in Google Cloud.

Google sign-in is for identity. It does not give the app Gmail or Drive access. For basic sign-in, ask for `openid`, `email`, and `profile` only.

## First: set up Google Cloud

1. In [Google Cloud Console](https://console.cloud.google.com/), create or choose a project.
2. Configure the Google Auth Platform consent/branding and audience. Add test accounts if the app is in external testing.
3. Create an OAuth client of type **Web application**.
4. Add the frontend origin under **Authorized JavaScript origins** when needed. For this Vite example: `http://localhost:5173`. Origins have no path.
5. Add the backend callback under **Authorized redirect URIs**: `http://localhost:5000/auth/google/callback`.
6. Save the client ID and secret. Put both in the backend environment; the secret must never be sent to React or committed to Git.

A redirect URI must match exactly: scheme, host, port, path, and trailing slash. If the app is deployed, use HTTPS and add the production origin and callback too. Console labels move over time, so use Google's current console prompts if the screens differ.

References: [Google's web server OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server) · [OpenID Connect guide](https://developers.google.com/identity/openid-connect/openid-connect)

## Decide how your app remembers a login

Google authenticates the user; your app still needs to remember that login on later requests. Pick one approach.

### Session cookie

Express keeps the login session and sends the browser a cookie with a session ID. This is usually a comfortable choice for a browser app. In production, use a persistent session store, an `HttpOnly` and `Secure` cookie, a suitable `SameSite` setting, and CSRF protection for state-changing requests.

### App JWT

After Google sign-in, the backend creates its **own short-lived JWT**. Protected API calls send it as `Authorization: Bearer <token>`. Verify it on every request and decide how logout, expiry, and revocation work.

Don't treat Google's access token as your app's login token. Don't put an app token in a URL in a real deployment: URLs can end up in browser history, logs, and referrer data. Prefer a secure cookie or a one-time code exchange.

The examples demonstrate JWTs because they're useful for learning. The MERN example puts the token in a query string and stores it in `localStorage`; change that before using this pattern for a real app.

## Add sign-in to an existing app

Work through these in order. Keep your current routes, database, and user model; add Google as another way to authenticate those users.

### 1. Install what is missing

Run in the backend folder. Skip packages already present:

```bash
npm install passport passport-google-oauth20 dotenv
npm install jsonwebtoken   # only if using JWTs
npm install mongoose      # only if using MongoDB
```

Load `.env` before Passport is configured, configure the strategy once at startup, then mount the auth router.

### 2. Add backend environment values

```env
GOOGLE_CLIENT_ID=your-web-client-id
GOOGLE_CLIENT_SECRET=your-web-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/auth/google/callback
FRONTEND_URL=http://localhost:5173
JWT_SECRET=use-a-long-random-secret
MONGO_URI=mongodb://127.0.0.1:27017/your_database
```

These go in the **backend** `.env`. Add `.env` to `.gitignore`. `VITE_` variables are exposed to frontend code, so never put a client secret or signing secret there. Production secrets belong in your hosting provider's secret store.

### 3. Store Google's ID on your user

Passport gives the verify callback a Google profile. `profile.id` is Google's stable account identifier (`sub` in OIDC). Save it; don't use email as the permanent identity key because an email address can change.

A simple Mongoose shape:

```js
const userSchema = new mongoose.Schema({
  googleId: { type: String, unique: true, sparse: true },
  email: { type: String, required: true, unique: true },
  name: String,
  profilePicture: String,
  role: { type: String, enum: ["user", "admin"], default: "user" },
});
```

If password login already exists, don't replace that user model. Add a provider identity to it and define how accounts are linked. In particular, don't silently join accounts just because the email strings match. Handle duplicate-key errors when two sign-ins race to create the same user.

### 4. Configure Passport to find or create the user

For a JWT-based app, Passport does not need to keep a login session. This example uses the CommonJS style already used by this repository:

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

The callback's job is to return your app's user, not to make authorization decisions based on a Google profile. If you choose sessions instead, configure Passport serialization/deserialization and a persistent session store; don't copy the JWT setup as well.

### 5. Add the two auth routes

Mount this router at `/auth`. The first route starts the redirect; the callback route is where Passport returns the authenticated app user.

```js
const router = require("express").Router();
const passport = require("passport");
const jwt = require("jsonwebtoken");

router.get("/google", passport.authenticate("google", {
  scope: ["openid", "email", "profile"],
}));

router.get("/google/callback",
  passport.authenticate("google", {
    session: false,
    failureRedirect: "/login?error=google",
  }),
  (req, res) => {
    const appToken = jwt.sign(
      { sub: req.user.id },
      process.env.JWT_SECRET,
      { expiresIn: "15m", issuer: "my-app" }
    );

    // Learning example only; use a cookie or one-time exchange in production.
    res.redirect(`${process.env.FRONTEND_URL}/auth/complete?token=${encodeURIComponent(appToken)}`);
  }
);

module.exports = router;
```

Mount the strategy before the routes:

```js
require("./src/config/passport");
app.use("/auth", require("./src/routes/auth"));
```

Keep the frontend destination in configuration. Don't let a request parameter choose an arbitrary redirect URL.

### 6. Start login from React

OAuth is a browser redirect, so use navigation rather than `fetch` or Axios:

```js
window.location.assign(`${import.meta.env.VITE_API_URL}/auth/google`);
```

For local development, the frontend `.env.local` can contain:

```env
VITE_API_URL=http://localhost:5000
```

After login, fetch your own `/api/user/me` endpoint to populate the UI. React route guards are helpful for navigation, but the backend must check authentication and permissions on every protected API endpoint. A valid login does not make a user an admin.

If using cookies across frontend/API origins, configure the exact CORS origin and credentials on both server and browser. Cookie `SameSite` and `Secure` settings must fit the deployed domains and HTTPS setup.

## Starting from an empty folder

If you don't have an app yet, create the backend first, then add a frontend if needed:

```bash
mkdir google-auth-app
cd google-auth-app
mkdir backend
cd backend
npm init -y
npm install express dotenv passport passport-google-oauth20 mongoose jsonwebtoken cors helmet
```

Create a server, user model, Passport config, auth routes, and auth middleware using the steps above. The server should load environment variables, connect to MongoDB, configure CORS/security middleware, load Passport, mount `/auth` and protected API routes, then listen on the configured port.

To add React/Vite:

```bash
cd ..
npm create vite@latest frontend -- --template react
cd frontend
npm install
```

Set `VITE_API_URL=http://localhost:5000` in `frontend/.env.local`, add the backend callback and frontend origin in Google Cloud, and add `.env*`, `node_modules/`, and build output to `.gitignore`.

A useful starting layout:

```text
google-auth-app/
  backend/
    src/config/passport.js
    src/middleware/requireAuth.js
    src/models/User.js
    src/routes/auth.js
    src/routes/user.js
    server.js
    .env                 # local secrets; never commit
  frontend/
    src/pages/Login.jsx
    .env.local           # public API URL only
```

## Run the examples in this folder

### `intro` — smallest demo

This starts on port `3000` and returns a JWT as JSON. Create `03_Google_Auth/intro/.env`:

```env
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
JWT_SECRET=use-a-long-random-secret
```

Register `http://localhost:3000/auth/google/callback` as the redirect URI, then:

```bash
cd 03_Google_Auth/intro
npm install
node app.js
```

It doesn't save users or include a frontend; it is just the shortest view of the Passport flow.

### `project` — MERN demo

Create `03_Google_Auth/project/backend/.env`:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/devhub
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/auth/google/callback
JWT_SECRET=use-a-long-random-secret
SESSION_SECRET=use-a-different-long-random-secret
FRONTEND_URL=http://localhost:5173
```

Register the callback URI, make sure MongoDB is running, then use two terminals:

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

Open `http://localhost:5173` and try the Google button.

### Things to fix in the MERN demo

These are useful learning points because the files currently don't agree with one another:

- `src/config/passport.js` searches for `googleId`, but `src/models/User.js` has no `googleId` field. Add and save the provider ID.
- Passport creates a token in its verify callback, while the model doesn't store the Google ID. A cleaner split is: Passport returns the saved user; the callback route issues the app token.
- The strategy callback is hard-coded as a relative URL. Read it from `GOOGLE_CALLBACK_URL`, then use that same exact URL in Google Cloud.
- The server enables Express sessions and `passport.session()`, while Google auth uses `session: false`. Pick sessions or JWTs and remove/configure the unused path. The default in-memory session store is for development only.
- The callback sends a JWT in the URL and the login page saves it in `localStorage`. Fine for seeing the redirect work; use a safer hand-off before deployment.
- The frontend API helper calls `/user`, but Express mounts the router at `/api/user`, and Vite has no proxy configured. Align the URL or add a Vite proxy.
- The admin route expects a `user` value in local storage, but login only stores a token. Fetch the current user and handle missing/invalid state.
- The backend package has no `start` script. For now use `node server.js`, or add a script to `package.json`.
- Restrict CORS to the frontend origin in deployment. The auth middleware should also return `401` when a valid token references a user that no longer exists.

## A few concepts worth remembering

| Term | In plain words |
|---|---|
| OAuth 2.0 | The authorization flow used to get the browser through Google's consent and callback steps. |
| OpenID Connect (OIDC) | The identity layer used for sign-in. `openid` asks for identity information. |
| Client ID | Public identifier for your app at Google. |
| Client secret | Server-only credential. Never expose it to browser code. |
| Scope | What information or API access the app requests. Keep scopes small. |
| Callback / redirect URI | Backend URL Google returns to after sign-in. It must match the Cloud Console entry exactly. |
| Access token | Used to call Google APIs when the user granted those scopes; it is not your app's login token. |
| ID token | Google's signed identity assertion. If your app handles one directly, verify signature, issuer, audience, and expiry on the server. |
| JWT | A signed app token. Its contents are not encrypted, so don't put secrets in its claims. |
| Session | Login state stored by the server and associated with a browser cookie. |

## Before deploying

- Use HTTPS and keep credentials in server-side environment/secrets storage.
- Use the Google subject (`profile.id` / `sub`) as the provider key, not email.
- Decide how a Google account links to an existing password account.
- Use a persistent session store if using sessions; set secure cookies and add CSRF protection.
- Keep app tokens out of URLs; set sensible expiry and logout behavior.
- Enforce roles and permissions in the backend, never from frontend state alone.
- Ask only for the identity scopes you need. Google API scopes such as Gmail or Drive may require extra consent and verification steps.
- Don't log secrets, tokens, authorization codes, or full profiles.

## Common problems

| What you see | Check this first |
|---|---|
| `redirect_uri_mismatch` | Compare callback URLs character for character: protocol, host, port, path, slash. |
| `invalid_client` | Check that backend env values belong to the right OAuth client and restart the server after editing `.env`. |
| `Cannot GET /auth/google` | Check that the auth router is mounted and that the frontend points at the running backend. |
| Google works, then the UI breaks | Check the callback redirect, Vite port, React route, and browser network/console errors. |
| `MongoServerSelectionError` | Start MongoDB or correct `MONGO_URI` and database permissions. |
| Duplicate users or missing Google ID | Make the Passport lookup and Mongoose schema use the same provider ID and define account-linking behavior. |
| CORS errors | Allow the exact frontend origin. Cookie requests need credentials on both sides; wildcard origins don't work with credentialed requests. |
| API returns `401` | Check the app token/session, expiry, `JWT_SECRET`, `Bearer` header, and whether the user still exists. |

