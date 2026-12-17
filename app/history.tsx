import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, StyleSheet, TextInput, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { EmptyState } from '@/components/EmptyState';
import { HistoryItemCard } from '@/components/HistoryItemCard';
import { SegmentedControl } from '@/components/SegmentedControl';
import { MIN_TOUCH, fontSize, radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useHistoryStore } from '@/store/historyStore';
import { SafeAreaView } from 'react-native-safe-area-context';

type DateFilter = 'all' | 'today' | 'week' | 'month';
const DAY = 24 * 60 * 60 * 1000;

function cutoffFor(filter: DateFilter): number {
  if (filter === 'all') return 0;
  if (filter === 'today') {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }
  return Date.now() - (filter === 'week' ? 7 : 30) * DAY;
}

export default function HistoryScreen() {
  const { colors } = useAppTheme();
  const { items, remove, clear } = useHistoryStore();
  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cutoff = cutoffFor(dateFilter);
    return items.filter((i) => {
      if (new Date(i.createdAt).getTime() < cutoff) return false;
      if (!q) return true;
      return (
        i.question.question.toLowerCase().includes(q) ||
        i.question.options.some((o) => o.text.toLowerCase().includes(q))
      );
    });
  }, [items, query, dateFilter]);

  const confirmClear = () =>
    Alert.alert('Clear all history?', `This permanently deletes ${items.length} saved result${items.length === 1 ? '' : 's'} from this device.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete all', style: 'destructive', onPress: clear },
    ]);

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]} edges={['bottom']}>
      <View style={styles.controls}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search questions and options"
          placeholderTextColor={colors.textMuted}
          style={[styles.search, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityLabel="Search history"
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
        <SegmentedControl
          value={dateFilter}
          onChange={setDateFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'today', label: 'Today' },
            { value: 'week', label: '7 days' },
            { value: 'month', label: '30 days' },
          ]}
        />
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <HistoryItemCard
            item={item}
            onPress={() => router.push({ pathname: '/result', params: { id: item.id } })}
            onDelete={() => remove(item.id)}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            icon={items.length ? 'search-outline' : 'time-outline'}
            title={items.length ? 'No matches' : 'No history yet'}
            message={items.length ? 'Try a different search or date filter.' : 'Analyzed questions are saved here on your device.'}
          />
        }
        ListFooterComponent={
          items.length > 0 ? <AppButton title="Clear all history" icon="trash-outline" variant="danger" onPress={confirmClear} /> : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  controls: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.sm },
  search: { minHeight: MIN_TOUCH, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, fontSize: fontSize.md },
  list: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
});
