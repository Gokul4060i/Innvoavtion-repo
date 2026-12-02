import { Pressable, View, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSession } from '../../lib/hooks';
import { signOut } from '../../lib/session';
import { config } from '../../lib/config';
import { Screen, Text, Button, Card, Loading, C } from '../../components/ui';
import { useToast } from '../../components/Toast';

function Item({ icon, label, onPress, testID }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} testID={testID} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: C.line }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={C.pine600} />
      <Text style={{ flex: 1, marginLeft: 12 }}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={C.inkMuted} />
    </Pressable>
  );
}

export default function Account() {
  const router = useRouter();
  const dispatch = useDispatch();
  const toast = useToast();
  const { isSignedIn, isReady, user } = useSession();
  const web = (path) => Linking.openURL(`${config.websiteUrl}${path}`);

  if (!isReady) return <Loading />;
  return (
    <Screen testID="account-screen">
      {isSignedIn ? (
        <Card style={{ marginBottom: 16 }}>
          <Text variant="h2" testID="account-name">Hi, {user.name.split(' ')[0]}</Text>
          <Text variant="muted">{user.email}</Text>
        </Card>
      ) : (
        <Card style={{ marginBottom: 16 }}>
          <Text variant="h3">Welcome to {config.storeName}</Text>
          <Text variant="muted" style={{ marginTop: 4 }}>Sign in to track orders, save addresses and check out faster.</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Button title="Sign in" onPress={() => router.push('/login')} style={{ flex: 1 }} testID="account-sign-in" />
            <Button title="Create account" variant="outline" onPress={() => router.push('/register')} style={{ flex: 1 }} />
          </View>
        </Card>
      )}

      <Card style={{ paddingVertical: 4 }}>
        {isSignedIn && (
          <>
            <Item icon="receipt-outline" label="My orders" onPress={() => router.push('/orders')} testID="menu-orders" />
            <Item icon="return-down-back-outline" label="Returns" onPress={() => router.push('/returns')} />
            <Item icon="location-outline" label="Addresses" onPress={() => router.push('/addresses')} testID="menu-addresses" />
            <Item icon="shield-checkmark-outline" label="Profile & security" onPress={() => router.push('/profile')} />
          </>
        )}
        <Item icon="heart-outline" label="Wishlist" onPress={() => router.push('/wishlist')} testID="menu-wishlist" />
        <Item icon="help-circle-outline" label="Help & contact" onPress={() => web('/contact')} />
        <Item icon="document-text-outline" label="Shipping, returns & policies" onPress={() => web('/returns')} />
        <Item icon="lock-closed-outline" label="Privacy policy" onPress={() => web('/privacy')} />
      </Card>

      {isSignedIn && (
        <Button
          title="Sign out"
          variant="outline"
          style={{ marginTop: 20 }}
          testID="sign-out"
          onPress={async () => {
            await dispatch(signOut());
            toast.success('Signed out');
          }}
        />
      )}
      <Text variant="muted" style={{ textAlign: 'center', marginTop: 24 }}>Staff? Use the {config.storeName} website to sign in.</Text>
    </Screen>
  );
}
