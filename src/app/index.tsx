import { decode } from 'base64-arraybuffer';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

const COLUMNS = 3;
const GAP = 6;
const PADDING = 16;

type Item = { id: string; image_path: string; url: string | null };

export default function WardrobeScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const tile = (width - PADDING * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('items')
      .select('id, image_path')
      .order('created_at', { ascending: false });
    if (error) {
      Alert.alert('Could not load wardrobe', error.message);
      return;
    }
    const rows = data ?? [];
    const paths = rows.map((r) => r.image_path).filter(Boolean) as string[];
    const urlByPath: Record<string, string> = {};
    if (paths.length > 0) {
      const { data: signed } = await supabase.storage
        .from('wardrobe')
        .createSignedUrls(paths, 3600);
      signed?.forEach((s) => {
        if (s.path && s.signedUrl) urlByPath[s.path] = s.signedUrl;
      });
    }
    setItems(rows.map((r) => ({ ...r, url: urlByPath[r.image_path] ?? null })));
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function uploadOne(base64: string, userId: string) {
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;

    const { error: upErr } = await supabase.storage
      .from('wardrobe')
      .upload(path, decode(base64), { contentType: 'image/jpeg' });
    if (upErr) throw upErr;

    const { error: dbErr } = await supabase.from('items').insert({ image_path: path });
    if (dbErr) {
      await supabase.storage.from('wardrobe').remove([path]);
      throw dbErr;
    }
  }

  async function handleResult(result: ImagePicker.ImagePickerResult) {
    if (result.canceled || result.assets.length === 0) return;
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) {
      Alert.alert('Not signed in', 'Please log in again.');
      return;
    }
    try {
      for (let i = 0; i < result.assets.length; i++) {
        setProgress(`Uploading ${i + 1} of ${result.assets.length}...`);
        const b64 = result.assets[i].base64;
        if (!b64) throw new Error('Could not read the photo data.');
        await uploadOne(b64, userId);
      }
    } catch (e: any) {
      Alert.alert('Upload failed', e?.message ?? 'Please try again.');
    } finally {
      setProgress(null);
      await load();
    }
  }

  async function fromGallery() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 20,
      quality: 0.6,
      base64: true,
    });
    await handleResult(result);
  }

  async function fromCamera() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access in settings.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      base64: true,
    });
    await handleResult(result);
  }

  function onAdd() {
    Alert.alert('Add clothing', 'Where is the photo?', [
      { text: 'Photo library', onPress: fromGallery },
      { text: 'Take a photo', onPress: fromCamera },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function onDelete(item: Item) {
    Alert.alert('Delete this item?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await supabase.storage.from('wardrobe').remove([item.image_path]);
          const { error } = await supabase.from('items').delete().eq('id', item.id);
          if (error) Alert.alert('Could not delete', error.message);
          await load();
        },
      },
    ]);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <ThemedText type="subtitle">My Wardrobe</ThemedText>
          <Pressable
            style={[styles.addButton, progress != null && styles.disabled]}
            onPress={onAdd}
            disabled={progress != null}>
            <ThemedText style={styles.addText}>+ Add</ThemedText>
          </Pressable>
        </View>

        {progress && (
          <ThemedText themeColor="textSecondary" style={styles.progress}>
            {progress}
          </ThemedText>
        )}

        {loading ? (
          <ActivityIndicator style={styles.center} />
        ) : items.length === 0 ? (
          <View style={styles.center}>
            <ThemedText themeColor="textSecondary">
              Nothing here yet. Tap "+ Add" to upload your first piece.
            </ThemedText>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) => i.id}
            numColumns={COLUMNS}
            columnWrapperStyle={{ gap: GAP }}
            contentContainerStyle={{
              gap: GAP,
              paddingHorizontal: PADDING,
              paddingBottom: BottomTabInset + 24,
            }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            renderItem={({ item }) => (
              <Pressable onLongPress={() => onDelete(item)}>
                <Image
                  source={item.url ? { uri: item.url } : undefined}
                  style={{
                    width: tile,
                    height: tile,
                    borderRadius: 10,
                    backgroundColor: theme.backgroundElement,
                  }}
                  contentFit="cover"
                />
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: PADDING,
    paddingVertical: 12,
  },
  addButton: {
    backgroundColor: '#208AEF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  addText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.5 },
  progress: { paddingHorizontal: PADDING, paddingBottom: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});