import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { filterPickupPoints, usePickupPoints } from '@/entities/pickup-point';
import { uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { FailureState } from '@/shared/ui/failure-state';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { SearchField } from '@/shared/ui/search-field';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremText } from '@/shared/ui/terem-text';
import { PointCard } from '../components/point-card';

function PointSeparator() {
  return <View style={styles.separator} />;
}

export function PointsScreen() {
  const { points, loading, error, reload } = usePickupPoints();
  const [query, setQuery] = useState('');
  const router = useRouter();
  const theme = useTheme();
  const searching = Boolean(query.trim());

  return (
    <FlatList
      data={filterPickupPoints(points, query)}
      keyExtractor={point => point.id}
      refreshing={loading && points.length > 0}
      onRefresh={reload}
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        <View style={styles.header}>
          <ScreenHeader title="Пункты выдачи" />
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Название или адрес"
            loading={loading}
            onRefresh={reload}
          />
          {error ? (
            <FailureState
              title={points.length ? 'Не удалось обновить пункты' : 'Пункты недоступны'}
              message={points.length ? `${error} Показаны ранее загруженные данные.` : error}
              onRetry={reload}
            />
          ) : null}
        </View>
      }
      ItemSeparatorComponent={PointSeparator}
      ListEmptyComponent={error && !points.length ? undefined : (
        <View style={styles.empty} accessibilityLiveRegion="polite">
          {loading && !points.length ? (
            <TeremText style={{ color: theme.textSecondary }}>Загружаем пункты…</TeremText>
          ) : (
            <>
              <TeremText variant="label">{searching ? 'Пункты не найдены' : 'Пока нет пунктов выдачи'}</TeremText>
              <TeremText style={{ color: theme.textSecondary }}>
                {searching ? 'Попробуйте другое название или адрес.' : 'Новые пункты появятся здесь.'}
              </TeremText>
              {searching ? (
                <TeremButton label="Сбросить поиск" variant="secondary" onPress={() => setQuery('')} />
              ) : null}
            </>
          )}
        </View>
      )}
      renderItem={({ item }) => (
        <PointCard
          point={item}
          onOpen={() => router.navigate({ pathname: '/', params: { point: item.id } })}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: uiSpacing.xl },
  header: { gap: uiSpacing.lg, marginBottom: uiSpacing.lg },
  separator: { height: uiSpacing.lg },
  empty: { gap: uiSpacing.md, paddingVertical: uiSpacing.xl },
});
