/** Lightweight toasts: short confirmations and errors shown at the top of the screen. */
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from './ui';

const Ctx = createContext({ show: () => {} });
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef();
  const insets = useSafeAreaInsets();

  const show = useCallback(
    (message, tone = 'success') => {
      clearTimeout(timer.current);
      setToast({ message, tone });
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      timer.current = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setToast(null)), 3200);
    },
    [opacity],
  );

  return (
    <Ctx.Provider value={{ show, success: (m) => show(m, 'success'), error: (m) => show(m, 'error') }}>
      {children}
      {toast && (
        <Animated.View pointerEvents="none" style={[styles.wrap, { top: insets.top + 8, opacity }]}>
          <View style={[styles.toast, toast.tone === 'error' && { backgroundColor: C.danger }]} accessibilityLiveRegion="polite" accessibilityRole="alert" testID="toast">
            <Text style={styles.text}>{toast.message}</Text>
          </View>
        </Animated.View>
      )}
    </Ctx.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: { backgroundColor: C.pine700, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, maxWidth: 480 },
  text: { color: '#fff', fontSize: 15, fontWeight: '500' },
});
