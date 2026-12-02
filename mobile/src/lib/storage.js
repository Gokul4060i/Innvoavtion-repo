/** JSON persistence for the guest cart and wishlist (AsyncStorage on phones, localStorage on web). */
import AsyncStorage from '@react-native-async-storage/async-storage';

export async function loadJSON(key, fallback) {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export async function saveJSON(key, value) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the cart simply isn't remembered */
  }
}
