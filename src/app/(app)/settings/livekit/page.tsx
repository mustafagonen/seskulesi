import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { isSuper } from '@/lib/roles';
import LiveKitSettingsForm from './settings-form';

export default async function LiveKitSettingsPage() {
  const session = await getServerSession(authOptions);
  if (!isSuper(session?.user?.email)) redirect('/lobby');

  return <LiveKitSettingsForm />;
}
