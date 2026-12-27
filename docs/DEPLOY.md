# Putting Thali online

Two ways are covered here. Vercel with Neon is the quicker one and is free for a personal copy. Docker is for a server of your own.

## Vercel and Neon

You need a GitHub account and a Vercel account.

### 1. Put the code on GitHub

Create an empty **private** repository on GitHub, then run this in the project folder with your repository's address:

```bash
git init -b main
git add .
git commit -m "Thali"
git remote add origin https://github.com/YOUR-NAME/thali.git
git push -u origin main
```

### 2. Import it on Vercel

Go to https://vercel.com/new, choose the repository and press **Deploy**. There is nothing to change. This first deploy has no database yet, so only the front page works.

### 3. Add the database

1. In the Vercel project, open **Storage**, choose to create a database, and pick **Neon**.
2. Choose the **Singapore** region, the closest one to India that Neon offers. It cannot be changed later. The app is set to run in Singapore too (`regions` in `vercel.json`), because it should be next to its database. If you pick another region, change that line to match.
3. Connect it to the project, for the **Production** environment only. Otherwise test deployments would write to your real data.

This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for you.

### 4. Decide who can use it

Anyone who opens the address can create an account. To keep a copy to yourself or a few people, add `ALLOWED_EMAILS` for Production in **Settings > Environment Variables**, with the email addresses separated by commas. Only those can then create an account.

### 5. Deploy again

In **Deployments**, open the menu on the latest one and choose **Redeploy**. The database's tables are created during the build.

### 6. Check it

Open `https://your-address/api/health`. It should say `"ok":true`. If not, it names what is missing. `signUps` is `open` when anyone can create an account, and `invited` when `ALLOWED_EMAILS` is set. `region` is where the app runs: `sin1` is Singapore, next to the database.

Create your account, then on your phone open the same address and use **Settings > Install**.

### Bring your log from the Claude version

In the Claude version, use **Download my data**. In Thali, go to **Settings > Your data > Choose a file**. Importing the same file twice does not add anything twice.

## Optional extras

Add these the same way as in step 4, then redeploy. `.env.example` lists every setting.

### Continue with Google

Free, and it leaves fewer passwords to forget. The button shows up once both settings below exist.

1. Open https://console.cloud.google.com/auth/overview, create a project and press **Get started**. Use `Thali` as the app name, choose **External** as the audience, and give your own email address for support and contact.
2. Under **Clients**, press **Create client** and choose **Web application**. Under **Authorized redirect URIs**, add `https://your-address/api/auth/callback/google`. It has to match your address exactly.
3. Copy the client ID and the client secret. Google shows the secret only once.
4. Add them on Vercel as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for **Production**, then redeploy.
5. Under **Audience**, press **Publish app**. Otherwise people are told that the app is still being tested.

Thali only asks for an email address and basic profile, which needs no review by Google. Until you verify your brand with Google, its page shows your web address instead of the name.

A Google login and an account with the same email address are one account. If the address was never confirmed by email, the old password stops working at that point, because a stranger could have typed the address in. An address that Google does not run, such as one from Yahoo, keeps using its password.

Google's brand rules ask for their logo on the button. It is not included; you can download it from https://developers.google.com/identity/branding-guidelines.

### Photo estimates and the coach

They need a key from one of two services. The app and the privacy page adapt to the one you use, after a redeploy.

|                           | `GROQ_API_KEY`                                                                          | `ANTHROPIC_API_KEY`                                         |
| ------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Get it at                 | https://console.groq.com/keys                                                           | https://platform.claude.com                                 |
| Price                     | Free                                                                                    | About a tenth of a US cent an estimate, from $5 of credit   |
| Room for everyone         | 60 to 85 photos a day, or about 130 estimates in all; the coach uses the same allowance | What you set as a spending limit in the Claude Console      |
| Spoken questions          | 200 a day, free                                                                         | Need a Groq key as well, because Claude does not take sound |
| Each person, and in total | 20 and 200 requests a day                                                               | 40 and 500 requests a day                                   |

The figures are from December 2026. If both keys are set, Claude is used. Change the last line with `AI_DAILY_LIMIT` and `AI_DAILY_TOTAL`.

With Groq:

- The daily allowance comes back bit by bit, not at midnight. The app says how long the wait is.
- Turn on **Zero Data Retention** at https://console.groq.com/settings/data-controls, so that nobody's photos or recordings are kept.
- Its photo model, Qwen 3.8 27B, is a preview that Groq can withdraw. The tab then says that photos cannot be read, and the log on Vercel names the setting to change: `AI_PHOTO_MODEL`. Models that read pictures are listed at https://console.groq.com/docs/vision.

### Password reset by email

Create a key at https://resend.com, verify a domain there, and set `RESEND_API_KEY` and `EMAIL_FROM`.

Without email, you can still reset a password from your computer. In the project folder, run `npm ci` and put your database's address in a `.env` file as `DATABASE_URL=...`. Neon shows the address under **Connect**; Vercel hides it once it is saved. Then:

```bash
npm run password -- you@example.com
```

### Your own domain

Add it in **Settings > Domains**, set `APP_URL` to it, and redeploy. People will have to sign in once more at the new address.

## If it was put online without GitHub

A copy that was uploaded straight to Vercel works the same, but pushing code does not update it. To change that, do step 1 above, then connect the repository under **Settings > Git** in the Vercel project. From then on, every push to `main` deploys. The database and settings stay as they are.

## Living with it

- **Updates**: every push to `main` deploys. The database is brought up to date first, and if that fails the old version stays up.
- **Backups**: use **Settings > Download backup** now and then. Neon can also restore a database to an earlier moment; how far back depends on the plan. The app notices a restored database and syncs again from the start.
- **Free limits**: in December 2026, Neon's free plan has 1 GB of storage and pauses the database after five minutes without use, so the first request after a break takes a moment. Vercel's free plan is for personal, non-commercial use.

## Before you open it to other people

- Set up email. Without it, nobody can reset a password without you. The sign-up page says so until you do.
- Set `CONTACT_EMAIL`. It appears on the privacy page.
- Read `/privacy` and `/terms` as the person responsible for them. Food and weight logs are personal data, and your country's law applies to how you handle them (in India, the Digital Personal Data Protection Act).

## Docker

On a server with Docker, in the project folder:

1. Copy `.env.example` to `.env`. Set `APP_URL` (such as `https://thali.example.com`), and add a line `POSTGRES_PASSWORD=` with letters and digits. Set `ALLOWED_EMAILS` if it should not be open to everyone.
2. Start it:

   ```bash
   docker compose up -d --build
   ```

3. Put a reverse proxy with HTTPS in front of port 3000, such as Caddy. The camera, offline use and installing all need HTTPS. The proxy must set `X-Forwarded-For` itself, because sign-in limits rely on it.

To update, get the new code and run the same command. To back up the database:

```bash
docker compose exec db pg_dump -U thali thali > thali.sql
```

To set a new password for someone:

```bash
docker compose run --rm tools npm run password -- you@example.com
```

## When something is wrong

| What you see                                       | Why, and what to do                                                                                  |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Nothing works except the front page                | Open `/api/health`. It names the missing setting. After adding it, redeploy                          |
| "This server only accepts invited email addresses" | Add the address to `ALLOWED_EMAILS` and redeploy                                                     |
| "This request came from another site"              | The app is open at an address it does not know. Set `APP_URL`, or add the address to `EXTRA_ORIGINS` |
| No "Photo or text" tab, no coach                   | Neither `GROQ_API_KEY` nor `ANTHROPIC_API_KEY` is set, or the app was not redeployed since           |
| Google says `redirect_uri_mismatch`                | The address in step 2 of "Continue with Google" is not exactly the app's address                     |
| Estimates always fail                              | The key has no credit, or is wrong. The server's log has the reason                                  |
| The camera or microphone does not start            | It needs HTTPS and permission. Typing always works                                                   |
| No microphone button in the coach                  | `GROQ_API_KEY` is not set, or the browser is too old to record                                       |
| An old version keeps showing                       | Close every tab of the app and open it again                                                         |
