import { useState } from 'react';
import { zodFieldErrors, errorMessage } from '@brightnest/shared';
import { useForgotPasswordMutation } from '../lib/api';
import { schemas } from '../lib/schemas';
import { Screen, Text, Button, Field, Notice } from '../components/ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const [send, { isLoading }] = useForgotPasswordMutation();

  async function submit() {
    const errs = zodFieldErrors(schemas.forgotPasswordSchema.safeParse({ email }));
    setError(errs.email || null);
    if (errs.email) return;
    try {
      await send({ email: email.trim() }).unwrap();
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen>
      <Text variant="display" style={{ marginBottom: 8 }}>Reset password</Text>
      {sent ? (
        <Notice tone="success" testID="reset-sent">If an account exists for {email.trim()}, we’ve emailed a reset link. Open it on this phone or any browser, choose a new password, then sign in here.</Notice>
      ) : (
        <>
          <Text variant="muted" style={{ marginBottom: 16 }}>We’ll email you a link to choose a new password.</Text>
          <Field label="Email" value={email} onChangeText={setEmail} error={error} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onSubmitEditing={submit} />
          <Button title="Send reset link" onPress={submit} loading={isLoading} />
        </>
      )}
    </Screen>
  );
}
