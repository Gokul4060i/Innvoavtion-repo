import { useRouter } from 'expo-router';
import { Screen, EmptyState, Button } from '../components/ui';

export default function NotFound() {
  const router = useRouter();
  return (
    <Screen>
      <EmptyState icon="compass-outline" title="Page not found" description="That link doesn't lead anywhere in the app." action={<Button title="Go to the shop" onPress={() => router.replace('/shop')} />} />
    </Screen>
  );
}
