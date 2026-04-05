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
    *   `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `NEXT_PUBLIC_LIVEKIT_URL`: From LiveKit
4.  **Google OAuth**: Remember to add your Netlify URL to the Authorized redirect URIs in Google Cloud Console: `https://your-site.netlify.app/api/auth/callback/google`
5.  **Build**: Trigger a manual build if it doesn't start automatically.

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
