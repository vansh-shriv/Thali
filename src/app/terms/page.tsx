import type { Metadata } from 'next';
import { DocumentPage } from '../../components/document-page';

export const metadata: Metadata = { title: 'Terms', description: 'What Thali is for, and what it is not.' };

export default function Terms() {
  return (
    <DocumentPage title="Terms" updated="23 December 2026">
      <h2>What Thali is</h2>
      <p>
        Thali is a diary with general guidance on food and exercise for healthy adults. It is not a medical service, and
        nothing in it is a diagnosis, a treatment or a prescription. It does not replace a doctor or a dietitian.
      </p>
      <h2>Before you use it</h2>
      <p>
        You must be 18 or older. See a doctor before following a calorie target if you are pregnant or breastfeeding,
        take medicine for diabetes or blood pressure, have a kidney, heart or thyroid condition, or have had an eating
        disorder. Stop and get medical help if you feel faint, have chest pain, or become unwell.
      </p>
      <h2>Numbers are estimates</h2>
      <p>
        Calories and nutrients come from typical recipes, packet labels, volunteers and, if you use them, AI estimates.
        They can be wrong. If you have a food allergy, always check the food itself and never rely on this app.
      </p>
      <h2>Your account</h2>
      <p>
        Keep your password to yourself. Do not try to break into the service, overload it, or use it to harm anyone.
        Accounts that do can be closed. You can close your own account at any time in Settings.
      </p>
      <h2>No guarantees</h2>
      <p>
        The app is provided as it is. It may change, have faults or stop, so download a backup of anything you want to
        keep. As far as the law allows, the people who run it are not liable for losses that come from using it.
      </p>
    </DocumentPage>
  );
}
