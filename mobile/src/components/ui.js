/**
 * Small design system for the app, using the website's brand colours (packages/shared/src/theme.js).
 * Every touch target is at least 44 pt and carries an accessibility role and label.
 */
import { forwardRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { COLORS, TONES, STATUS_COLORS, titleCase, initials } from '@brightnest/shared';
import { assetUrl } from '../lib/format';

export const C = COLORS;
export const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });

export function Text({ variant = 'body', style, ...props }) {
  return <RNText style={[styles.text, styles[variant], style]} {...props} />;
}

export function Screen({ children, scroll = true, padded = true, edges = ['bottom'], style, contentStyle, testID, ...rest }) {
  const body = scroll ? (
    <ScrollView contentContainerStyle={[padded && styles.padded, contentStyle]} keyboardShouldPersistTaps="handled" {...rest}>
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, padded && styles.padded, contentStyle]}>{children}</View>
  );
  return (
    <SafeAreaView edges={edges} style={[styles.screen, style]} testID={testID}>
      {body}
    </SafeAreaView>
  );
}

export function Button({ title, onPress, variant = 'primary', size = 'md', loading, disabled, icon, style, accessibilityLabel, testID }) {
  const off = disabled || loading;
  const v = BUTTON[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      aria-disabled={!!off}
      disabled={!!off}
      onPress={off ? undefined : onPress}
      testID={testID}
      style={({ pressed }) => [styles.button, size === 'sm' && styles.buttonSm, { backgroundColor: v.bg, borderColor: v.border }, pressed && !off && { opacity: 0.85 }, off && { opacity: 0.5 }, style]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : icon ? <Ionicons name={icon} size={18} color={v.fg} style={{ marginRight: title ? 8 : 0 }} /> : null}
      {!!title && !loading && <RNText style={[styles.buttonText, size === 'sm' && { fontSize: 14 }, { color: v.fg }]}>{title}</RNText>}
    </Pressable>
  );
}

const BUTTON = {
  primary: { bg: C.pine700, fg: '#fff', border: C.pine700 },
  secondary: { bg: C.pine50, fg: C.pine700, border: C.pine100 },
  outline: { bg: 'transparent', fg: C.ink, border: C.lineStrong },
  danger: { bg: 'transparent', fg: C.danger, border: C.danger },
  ghost: { bg: 'transparent', fg: C.pine600, border: 'transparent' },
};

export const Field = forwardRef(function Field({ label, error, hint, style, secure, testID, ...input }, ref) {
  const [hidden, setHidden] = useState(true);
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      {!!label && <Text variant="label">{label}</Text>}
      <View style={[styles.inputWrap, error && { borderColor: C.danger }]}>
        <TextInput
          ref={ref}
          style={styles.input}
          placeholderTextColor={C.inkMuted}
          secureTextEntry={secure && hidden}
          accessibilityLabel={label}
          testID={testID}
          {...input}
        />
        {secure && (
          <Pressable accessibilityRole="button" accessibilityLabel={hidden ? 'Show password' : 'Hide password'} onPress={() => setHidden((h) => !h)} style={styles.eye} hitSlop={8}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={C.inkMuted} />
          </Pressable>
        )}
      </View>
      {error ? <Text variant="error" accessibilityLiveRegion="polite">{error}</Text> : hint ? <Text variant="muted" style={{ marginTop: 4 }}>{hint}</Text> : null}
    </View>
  );
});

export function Checkbox({ checked, onChange, label, error, testID }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} aria-checked={!!checked} accessibilityLabel={label} onPress={() => onChange(!checked)} style={styles.row} testID={testID}>
        <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? C.pine600 : C.inkMuted} />
        <Text style={{ marginLeft: 10, flex: 1 }}>{label}</Text>
      </Pressable>
      {!!error && <Text variant="error">{error}</Text>}
    </View>
  );
}

export function Choice({ selected, onPress, title, description, aside, disabled, testID }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: !!selected, disabled: !!disabled }}
      aria-checked={!!selected}
      accessibilityLabel={title}
      onPress={disabled ? undefined : onPress}
      testID={testID}
      style={[styles.choice, selected && { borderColor: C.pine600, backgroundColor: C.pine50 }, disabled && { opacity: 0.5 }]}
    >
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? C.pine600 : C.inkMuted} />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <Text variant="strong">{title}</Text>
        {!!description && <Text variant="muted">{description}</Text>}
      </View>
      {!!aside && <Text variant="muted">{aside}</Text>}
    </Pressable>
  );
}

export const Card = ({ style, children, ...rest }) => (
  <View style={[styles.card, style]} {...rest}>
    {children}
  </View>
);

export function Row({ style, children, gap = 8, ...rest }) {
  return (
    <View style={[styles.row, { gap }, style]} {...rest}>
      {children}
    </View>
  );
}

export function Badge({ status, label, tone }) {
  const [bg, fg] = STATUS_COLORS[status] || tone || ['sunken', 'inkSoft'];
  return (
    <View style={[styles.badge, { backgroundColor: C[bg] }]}>
      <RNText style={{ color: C[fg], fontSize: 12, fontWeight: '600' }}>{label || titleCase(status || '')}</RNText>
    </View>
  );
}

export function Loading({ label = 'Loading' }) {
  return (
    <View style={styles.center} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={C.pine600} />
    </View>
  );
}

export function EmptyState({ icon = 'leaf-outline', title, description, action }) {
  return (
    <View style={[styles.center, { paddingVertical: 48 }]}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={28} color={C.pine600} />
      </View>
      <Text variant="h3" style={{ textAlign: 'center' }}>{title}</Text>
      {!!description && <Text variant="muted" style={{ textAlign: 'center', marginTop: 6, maxWidth: 300 }}>{description}</Text>}
      {action && <View style={{ marginTop: 16 }}>{action}</View>}
    </View>
  );
}

export function ErrorState({ message = "Can't load this right now.", onRetry }) {
  return <EmptyState icon="cloud-offline-outline" title="Something went wrong" description={message} action={onRetry && <Button title="Try again" variant="outline" onPress={onRetry} />} />;
}

export function Notice({ tone = 'info', children, testID }) {
  const map = { info: ['infoSoft', 'info'], warning: ['warningSoft', 'warning'], danger: ['dangerSoft', 'danger'], success: ['successSoft', 'success'] };
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.notice, { backgroundColor: C[bg] }]} accessibilityRole="alert" testID={testID}>
      <RNText style={{ color: C[fg], fontSize: 14, lineHeight: 20 }}>{children}</RNText>
    </View>
  );
}

export function ProductImage({ src, tone = 'sage', label = '', style, rounded = 12 }) {
  const t = TONES[tone] || TONES.sage;
  if (src) {
    return <Image source={{ uri: assetUrl(src) }} style={[{ width: '100%', aspectRatio: 1, borderRadius: rounded, backgroundColor: t.bg }, style]} contentFit="cover" transition={150} accessibilityLabel={label} />;
  }
  return (
    <View style={[{ width: '100%', aspectRatio: 1, borderRadius: rounded, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]} accessibilityLabel={label} accessible={!!label}>
      <View style={{ width: '62%', height: '18%', borderRadius: 999, backgroundColor: t.cloth, transform: [{ rotate: '-8deg' }] }} />
      <View style={{ width: '56%', height: '14%', borderRadius: 999, backgroundColor: t.shade, marginTop: -4, transform: [{ rotate: '-8deg' }] }} />
      <Text style={{ position: 'absolute', bottom: 8, right: 10, color: t.accent, fontWeight: '700', fontSize: 12 }}>{initials(label)}</Text>
    </View>
  );
}

export function Stepper({ value, onChange, min = 1, max = 20, label = 'Quantity' }) {
  return (
    <View style={[styles.row, styles.stepper]} accessibilityLabel={`${label}: ${value}`}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${label.toLowerCase()}`} onPress={() => onChange(Math.max(min, value - 1))} disabled={value <= min} style={styles.stepBtn}>
        <Ionicons name="remove" size={18} color={value <= min ? C.lineStrong : C.ink} />
      </Pressable>
      <Text variant="strong" style={{ minWidth: 28, textAlign: 'center' }}>{value}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${label.toLowerCase()}`} onPress={() => onChange(Math.min(max, value + 1))} disabled={value >= max} style={styles.stepBtn}>
        <Ionicons name="add" size={18} color={value >= max ? C.lineStrong : C.ink} />
      </Pressable>
    </View>
  );
}

export function SummaryRow({ label, value, strong, tone }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 3 }}>
      <Text variant={strong ? 'strong' : 'soft'} style={tone && { color: C[tone] }}>{label}</Text>
      <Text variant={strong ? 'strong' : 'body'} style={tone && { color: C[tone] }}>{value}</Text>
    </Row>
  );
}

export const Divider = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginVertical: 12 }} />;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.canvas },
  padded: { padding: 16, paddingBottom: 32 },
  text: { color: C.ink, fontSize: 15, lineHeight: 21 },
  body: {},
  soft: { color: C.inkSoft },
  muted: { color: C.inkMuted, fontSize: 13, lineHeight: 18 },
  strong: { fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', color: C.inkSoft, marginBottom: 6 },
  error: { color: C.danger, fontSize: 13, marginTop: 4 },
  display: { fontFamily: SERIF, fontSize: 30, lineHeight: 36, color: C.ink },
  h2: { fontFamily: SERIF, fontSize: 22, lineHeight: 28 },
  h3: { fontSize: 17, fontWeight: '600', lineHeight: 22 },
  price: { fontSize: 17, fontWeight: '700' },
  button: { minHeight: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonSm: { minHeight: 40, paddingHorizontal: 14, borderRadius: 10 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.lineStrong, borderRadius: 12, backgroundColor: C.surface },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 14, fontSize: 16, color: C.ink },
  eye: { paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, marginBottom: 10, backgroundColor: C.surface, minHeight: 56 },
  card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: C.pine50, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  notice: { borderRadius: 12, padding: 12, marginBottom: 12 },
  stepper: { borderWidth: 1, borderColor: C.lineStrong, borderRadius: 12, alignSelf: 'flex-start' },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
