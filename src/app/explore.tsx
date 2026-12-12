import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useSession } from '@/hooks/use-session';
import { supabase } from '@/lib/supabase';

export default function AccountScreen() {
  const { session } = useSession();

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) Alert.alert('Could not sign out', error.message);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe}>
        <ThemedText type="subtitle">Account</ThemedText>

        <View style={styles.block}>
          <ThemedText themeColor="textSecondary">Signed in as</ThemedText>
          <ThemedText>{session?.user.email ?? ''}</ThemedText>
        </View>

        <Pressable style={styles.button} onPress={signOut}>
          <ThemedText style={styles.buttonText}>Sign out</ThemedText>
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1, padding: 24, gap: 16 },
  block: { gap: 4 },
  button: {
    backgroundColor: '#D9534F',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 16 },
});