import { redirect } from 'next/navigation';

/** The app's address on its own opens the dashboard; the dashboard sends signed-out visitors to sign in. */
export default function Home() {
  redirect('/interested');
}
