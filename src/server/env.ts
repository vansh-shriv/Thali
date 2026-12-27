/**
 * Settings from the environment. Only DATABASE_URL is needed in production, and `npm run dev` needs none. See .env.example for what each one does.
 */
const read = (name: string) => process.env[name]?.trim() || undefined;
const isProduction = () => process.env.NODE_ENV === 'production';
const origin = (host: string | undefined) => (host ? `https://${host}` : undefined);

/** Something is missing from the server's settings. The message names the setting and never its value, so it can be shown. */
export class SettingError extends Error {}

/** `next build` imports the server code without a real environment, so problems are reported on first use instead */
export const env = {
  get databaseUrl() {
    const url = read('DATABASE_URL') ?? read('POSTGRES_URL');
    if (url) return url;
    if (isProduction()) throw new SettingError('DATABASE_URL is not set. Add a Postgres connection string.');
    return 'pglite:./.data/thali';
  },
  get migrateOnStart() {
    return read('MIGRATE_ON_START') === '1';
  },
  /** Signs sessions. Without it, the server makes a key of its own (see secret.ts). */
  get authSecret() {
    const secret = read('BETTER_AUTH_SECRET');
    if (secret && secret.length < 32)
      throw new SettingError('BETTER_AUTH_SECRET is too short. Use at least 32 random characters, or leave it out.');
    return secret;
  },
  /** The public address. Vercel and Render set their own variables, so APP_URL is only needed elsewhere or with a custom domain. */
  get appUrl() {
    return (
      read('APP_URL')?.replace(/\/+$/, '') ??
      origin(read('VERCEL_PROJECT_PRODUCTION_URL')) ??
      read('RENDER_EXTERNAL_URL') ??
      `http://localhost:${read('PORT') ?? 3000}`
    );
  },
  /** Every address the app may be opened at, for the cross-site request check */
  get trustedOrigins() {
    return [
      ...new Set([
        this.appUrl,
        origin(read('VERCEL_URL')),
        origin(read('VERCEL_BRANCH_URL')),
        read('RENDER_EXTERNAL_URL'),
        ...list('EXTRA_ORIGINS'),
      ]),
    ].filter((v): v is string => Boolean(v));
  },
  /** If set, only these email addresses can create an account */
  get allowedEmails() {
    return list('ALLOWED_EMAILS').map((e) => e.toLowerCase());
  },
  get email() {
    const key = read('RESEND_API_KEY');
    const from = read('EMAIL_FROM');
    return key && from ? { key, from, url: read('RESEND_BASE_URL') ?? 'https://api.resend.com' } : null;
  },
  /** "Continue with Google". The button only shows when both are set. */
  get google() {
    const clientId = read('GOOGLE_CLIENT_ID');
    const clientSecret = read('GOOGLE_CLIENT_SECRET');
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  },
  /** Photo and text estimates, and the coach. If both keys are set, Claude is used. */
  get ai() {
    const claude = read('ANTHROPIC_API_KEY');
    const key = claude ?? read('GROQ_API_KEY');
    if (!key) return null;
    const service = claude ? ('claude' as const) : ('groq' as const);
    const usual = {
      claude: { model: 'claude-haiku-5-5', photoModel: undefined, dailyLimit: 40, dailyTotal: 500 },
      // The free plan has room for about 65 estimates a day with this model, and as many with its spare
      groq: { model: 'openai/gpt-oss-120b', photoModel: 'qwen/qwen3.8-27b', dailyLimit: 20, dailyTotal: 200 },
    }[service];
    const model = read('AI_MODEL') ?? usual.model;
    return {
      service,
      key,
      model,
      photoModel: read('AI_PHOTO_MODEL') ?? usual.photoModel ?? model,
      url: groqUrl(),
      /** Requests a day for one person, and for everyone together */
      dailyLimit: Number(read('AI_DAILY_LIMIT') ?? usual.dailyLimit) || 0,
      dailyTotal: Number(read('AI_DAILY_TOTAL') ?? usual.dailyTotal) || 0,
    };
  },
  /** Spoken questions for the coach. Claude does not take sound, so this is always Groq, also next to a Claude key. */
  get voice() {
    const key = read('GROQ_API_KEY');
    if (!key || !this.ai) return null;
    return { key, model: read('AI_VOICE_MODEL') ?? 'whisper-large-v3', url: groqUrl() };
  },
  get foodDataUrl() {
    return read('OPEN_FOOD_FACTS_URL') ?? 'https://world.openfoodfacts.org';
  },
  /** Header that holds the visitor's address, for sign-in limits. It must be one your host sets itself, or it can be faked. */
  get clientIpHeaders() {
    const own = list('CLIENT_IP_HEADER');
    if (own.length) return own;
    if (read('VERCEL')) return ['x-real-ip', 'x-forwarded-for'];
    if (read('RENDER')) return ['cf-connecting-ip', 'x-forwarded-for'];
    return ['x-forwarded-for'];
  },
  get contactEmail() {
    return read('CONTACT_EMAIL');
  },
};

const groqUrl = () => read('GROQ_BASE_URL') ?? 'https://api.groq.com/openai/v1';

function list(name: string) {
  return (read(name) ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}
