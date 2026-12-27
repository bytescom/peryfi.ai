import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const memory = new Map<string, string>();

function webGet(key: string): string | null {
  if (typeof localStorage === 'undefined') return memory.get(key) ?? null;
  return localStorage.getItem(key);
}

function webSet(key: string, value: string) {
  if (typeof localStorage === 'undefined') memory.set(key, value);
  else localStorage.setItem(key, value);
}

function webDelete(key: string) {
  memory.delete(key);
  if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
}

export async function vaultGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return webGet(key);
  try {
    if (!(await SecureStore.isAvailableAsync())) return memory.get(key) ?? null;
    return await SecureStore.getItemAsync(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

export async function vaultSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    webSet(key, value);
    return;
  }
  try {
    if (!(await SecureStore.isAvailableAsync())) {
      memory.set(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch {
    memory.set(key, value);
  }
}

export async function vaultDelete(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webDelete(key);
    return;
  }
  try {
    if (!(await SecureStore.isAvailableAsync())) {
      memory.delete(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  } catch {
    memory.delete(key);
  }
}
