import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { DocumentPage } from '../../components/document-page';
import { env } from '../../server/env';

export const metadata: Metadata = {
  title: 'Privacy',
  description: 'What Thali stores, where it goes and how to delete it.',
};

export default function Privacy() {
  return (
    <DocumentPage title="Privacy" updated="27 December 2026">
      <p>A food and weight log is personal, so this page says exactly what the app does with it.</p>
      <h2>What is stored</h2>
      <ul>
        <li>
          Your email address, and a scrambled form of your password that cannot be turned back into it. If you continue
          with Google there is no password, only the number of your Google account.
        </li>
        <li>
          The answers behind your plan: birth month and year, height, sex, weights, activity level and food preference.
        </li>
        <li>What you log: food, exercise, weight, waist, water, steps and sleep, and the foods and meals you save.</li>
        <li>
          For each device you sign in on, its network address, its browser name and the time, so that sessions can be
          ended and break-in attempts slowed down.
        </li>
      </ul>
      <p>
        This is kept in the app’s database. A copy of your log is also kept in your browser, so the app works offline.
        Signing out removes that copy.
      </p>
      <h2>Progress photos</h2>
      <p>
        The photos you take of your body stay in the browser of the device you take them on. They are never sent to this
        app’s server, to an AI service or to anyone else, and they are not in your account, so your other devices do not
        have them. The camera is only on while its screen is open. A video of yourself, if you choose one, is only read
        on your device to pick the photos out of it, and it is not kept. Comparing photos, and making a film or a video
        of them, happens on your device as well.
      </p>
      <p>
        To line the photos up, the app has to know where you are in the picture. Two small programs that recognise
        shoulders, hips and the outline of a body work that out. They are downloaded from this site once and run on your
        device, so no picture leaves it for that. They do not recognise who you are, and what they find is not kept.
      </p>
      <p>
        You can save them as a file, and delete one day or all of them. When you sign out, you choose whether they stay
        on the device. Someone else who signs in there does not see them in the app. Deleting your account deletes them
        from the device you do it on.
      </p>
      <h2>What leaves the app</h2>
      <ul>
        <Suspense fallback={<Estimates service={env.ai?.service} voice={env.voice !== null} />}>
          <AskServer />
        </Suspense>
        <li>
          <b>Barcodes.</b> The number on the packet is sent to Open Food Facts from our server, without anything about
          you.
        </li>
        <li>
          <b>Google.</b> If you continue with Google, it learns that you use Thali and tells the app your email address,
          name and picture. The app keeps the email address and drops the rest. If you do not, Google is not involved.
        </li>
        <li>
          <b>Emails.</b> If this server sends password links, your address is passed to Resend, which delivers them.
        </li>
      </ul>
      <p>
        Nothing is sold or used for advertising. There are no analytics or tracking scripts. The only cookies are the
        one that keeps you signed in and, while you sign in with Google, one that lasts five minutes.
      </p>
      <h2>Seeing and deleting your data</h2>
      <p>
        In Settings you can download everything you have logged, and delete your account. Deleting removes your data
        from the database straight away. The hosting company may keep database backups for a limited time after that.
      </p>
    </DocumentPage>
  );
}

/** Vercel knows the AI service when it builds the page. A Docker image is built without settings, so there the running server says. */
async function AskServer() {
  await connection();
  return <Estimates service={env.ai?.service} voice={env.voice !== null} />;
}

const GROQ = 'Groq, an American company that runs AI models';

function Estimates({ service, voice }: { service: 'groq' | 'claude' | undefined; voice: boolean }) {
  if (!service) return null;
  const claude = service === 'claude';
  return (
    <li>
      <b>Estimates and the coach.</b> If you use them, the{' '}
      {voice && !claude ? 'photo, text or recording' : 'photo or text'} goes to{' '}
      {claude ? 'Anthropic, the company behind the Claude AI model' : GROQ}.
      {voice && claude && ` What you say to the coach is turned into words by ${GROQ}.`} For the coach this includes
      your age, sex, height, weight, targets, and today’s food and exercise. Your email address is not sent. Photos are
      shrunk first, which removes location details. The app does not keep these photos{voice && ' or recordings'}.
      {(!claude || voice) &&
        ' Groq says that it does not keep what it gets either, except for up to 30 days when it looks into a fault or misuse, and that it does not train AI with it.'}
    </li>
  );
}
