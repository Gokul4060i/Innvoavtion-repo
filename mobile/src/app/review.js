import { useState } from 'react';
import { Pressable } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { zodFieldErrors, errorMessage } from '@brightnest/shared';
import { useCreateReviewMutation } from '../lib/api';
import { schemas } from '../lib/schemas';
import { Screen, Text, Button, Field, Notice, Row, C } from '../components/ui';
import { RequireAuth } from '../components/RequireAuth';
import { useToast } from '../components/Toast';

function Review() {
  const { productId, name } = useLocalSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [create, { isLoading }] = useCreateReviewMutation();
  const [form, setForm] = useState({ rating: 0, title: '', body: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);

  async function submit() {
    const errs = zodFieldErrors(schemas.reviewSchema.safeParse(form));
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await create({ productId, ...form }).unwrap();
      toast.success('Thanks! Your review will appear once approved.');
      router.back();
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Write a review' }} />
      <Text variant="h3" style={{ marginBottom: 12 }}>{name}</Text>
      <Text variant="label">Your rating</Text>
      <Row style={{ marginBottom: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: form.rating === n }} aria-checked={form.rating === n} accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} onPress={() => setForm((f) => ({ ...f, rating: n }))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={n <= form.rating ? 'star' : 'star-outline'} size={28} color={C.clay500} />
          </Pressable>
        ))}
      </Row>
      {!!errors.rating && <Text variant="error">{errors.rating}</Text>}
      <Field label="Title" value={form.title} onChangeText={(v) => setForm((f) => ({ ...f, title: v }))} error={errors.title} maxLength={80} style={{ marginTop: 12 }} />
      <Field label="Review" value={form.body} onChangeText={(v) => setForm((f) => ({ ...f, body: v }))} error={errors.body} multiline maxLength={1000} />
      {!!message && <Notice tone="danger">{message}</Notice>}
      <Button title="Submit review" onPress={submit} loading={isLoading} />
    </Screen>
  );
}

export default function ReviewScreen() {
  return (
    <RequireAuth>
      <Review />
    </RequireAuth>
  );
}
