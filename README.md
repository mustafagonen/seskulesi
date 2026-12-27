This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

### Netlify Deployment

Since the project has been updated to support Netlify, follow these steps:

1.  **Connect to GitHub**: Link your repository to Netlify.
2.  **Netlify Settings**: The `netlify.toml` file will automatically configure:
    *   **Build Command**: `npm run build`
    *   **Publish Directory**: `.next`
    *   **Node Version**: `20`
3.  **Environment Variables**: You MUST add these in the Netlify UI:
    *   `NEXTAUTH_URL`: Your Netlify site URL (e.g. `https://seskulesi.netlify.app`)
    *   `NEXTAUTH_SECRET`: Generate a secure random string
    *   `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`: From Google Cloud Console
    *   `NEXT_PUBLIC_FIREBASE_API_KEY`, etc.: From Firebase Console
    *   `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY`: Firebase Admin service account credentials (required for server-side Firestore access)
4.  **Google OAuth**: Remember to add your Netlify URL to the Authorized redirect URIs in Google Cloud Console: `https://your-site.netlify.app/api/auth/callback/google`
5.  **Build**: Trigger a manual build if it doesn't start automatically.

### Runtime configuration (System Settings console)

Everything that is not needed to *reach* the database lives in Firestore and is managed
by super commanders at `/settings/livekit` (sidebar: **Sistem Ayarları**):

| Firestore document            | Contents                                        | Env fallback (used until first save)                      |
| ----------------------------- | ----------------------------------------------- | --------------------------------------------------------- |
| `systemSettings/livekit`      | LiveKit URL, API key, API secret                | `LIVEKIT_URL` / `NEXT_PUBLIC_LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
| `systemSettings/access`       | Extra super commander e-mails                   | `SUPER_COMMANDER_EMAILS` (comma separated)                |
| `systemSettings/mail`         | Resend API key, OTP sender name / address       | `RESEND_API_KEY`, `MAIL_FROM_NAME`, `MAIL_FROM_ADDRESS`   |
| `systemSettingsAudit/*`       | Who changed which fields, when (no secret values)| —                                                         |

*   The **root commander** is always authorized and cannot be removed. It defaults to
    `mustfgnn1907@gmail.com` and can be overridden with `NEXT_PUBLIC_ROOT_COMMANDER_EMAIL`.
*   Secrets (LiveKit API secret, Resend key) are only used by server routes and are never
    returned to the browser; the console shows a masked value and leaves the stored secret
    untouched when the field is submitted empty.
*   Every save is also written to a **Netlify Blobs** store (`system-settings`), independent of
    Firestore. The newest copy wins, so settings stay readable and the LiveKit account can be
    changed while the Firestore quota is exhausted; Firestore is brought up to date afterwards.
    Outside Netlify (e.g. `npm run dev`) this store is unavailable and only Firestore is used.
*   Values are cached server-side for 10 min; saves made on another instance are picked up from
    the Blobs store within 30 s.
*   **Game tables do not use Firestore listeners.** Each table is one document in `gameSecrets`
    (blackjack: `rooms/{roomId}/blackjack/main`); the server pushes the redacted state to the room over
    the LiveKit data channel (`src/lib/games/live.ts`), and only one client advances bots and timers
    (`src/hooks/useTableDriver.ts`). Clients must never be allowed to read `gameSecrets`.
*   **Firestore security rules must deny client SDK access to `systemSettings` and
    `systemSettingsAudit`.** Make sure no wildcard rule grants reads or writes there; the
    server reads them through the Firebase Admin SDK only.

> [!IMPORTANT]
> The project uses **@netlify/plugin-nextjs** for optimal Next.js performance on Netlify.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
